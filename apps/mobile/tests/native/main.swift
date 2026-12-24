// swiftc targets/logging/_shared/{Journal,NightWrite}.swift tests/native/main.swift -o /tmp/dwd-test
import Foundation

let path = URL(fileURLWithPath: CommandLine.arguments[1])
let store = LogFile(path)
let guest = LogTarget(owner: "guest", scope: "guest", destination: "session", member: nil,
                      revision: nil, plan: nil, bottle: nil, first: true, expires: 50000, needsReview: false)
let emptyQuick = LiveSession(startedAt: nil, drinks: 0, chasers: 0, lastDrinkAt: nil, lastChaserAt: nil,
                             planGrams: nil, loggedGrams: nil, endAction: .finishSession, pending: false,
                             entryIds: [], readAt: nil)
switch CommandLine.arguments[2] {
case "prepare":
    try store.update { state in
        state.select(guest, session: emptyQuick)
        precondition(state.display(at: 500).summary?.endAction == nil)
    }
case "tap":
    try store.update { state in
        let key = state.key
        precondition(state.tap("drink", key: key, now: 1000) != nil)
        precondition(state.tap("drink", key: key, now: 1200) == nil)
        precondition(state.tap("shot", key: key, now: 1400) != nil)
        precondition(state.tap("chaser", key: "old", now: 1500) == nil)
        precondition(state.tap("chaser", key: key, now: 50000) == nil)
        precondition(state.display(at: 1600).summary?.drinks == 2)
        precondition(state.display(at: 1600).summary?.startedAt == 1000)
        precondition(state.display(at: 1600).summary?.lastDrinkAt == 1400)
        precondition(state.display(at: 1600).summary?.endAction == .finishSession)
    }
case "restore":
    try store.update { state in
        precondition(state.queue.map(\.time) == [1000,1400])
        let id = state.queue[1].id
        _ = state.tap("undo:" + id, key: state.key, now: 1800)
        precondition(state.queue.count == 1)
        precondition(state.display(at: 1800).summary?.lastDrinkAt == 1000)
        let chaser = state.tap("chaser", key: state.key, now: 2000)!
        precondition(state.display(at: 2100).summary?.chasers == 1)
        precondition(state.display(at: 2100).summary?.lastDrinkAt == 1000)
        var imported = emptyQuick
        imported.startedAt = 1000
        imported.drinks = 1
        imported.chasers = 1
        imported.lastDrinkAt = 1000
        imported.lastChaserAt = 2000
        imported.entryIds = [state.queue[0].id, chaser.id]
        state.select(guest, session: imported)
        precondition(state.display(at: 2100).summary?.drinks == 1)
        precondition(state.display(at: 2100).summary?.chasers == 1)
        let old = state.key
        state.select(nil)
        state.select(guest)
        precondition(state.tap("drink", key: old, now: 2000) == nil)
        let night = LogTarget(owner: "actor", scope: "night", destination: "n", member: "a",
                              revision: 1, plan: "p", bottle: nil, first: false, expires: 9000, needsReview: false)
        let emptyNight = LiveSession(startedAt: 500, drinks: 0, chasers: 0, lastDrinkAt: nil, lastChaserAt: nil,
                                     planGrams: 20, loggedGrams: 0, endAction: .leaveNight, pending: false,
                                     entryIds: [], readAt: 3000)
        state.select(night, session: emptyNight)
        let tap = state.tap("drink", key: state.key, now: 4000)!
        precondition(state.display(at: 4000).summary?.drinks == 0)
        precondition(state.display(at: 4000).summary?.pending == true)
        let receipt = LiveReceipt(id: tap.id, kind: "drink", time: 4000, ethanolGrams: 10, acceptedAt: 4100)
        state.confirm(receipt, for: tap)
        state.confirm(receipt, for: tap)
        state.queue.removeAll { $0.id == tap.id }
        precondition(state.display(at: 4100).summary?.drinks == 1)
        precondition(state.display(at: 4100).summary?.planProgress == 0.5)
        var refreshed = emptyNight
        refreshed.drinks = 1
        refreshed.lastDrinkAt = 4000
        refreshed.loggedGrams = 10
        refreshed.entryIds = [tap.id]
        refreshed.readAt = 4200
        state.select(night, session: refreshed)
        precondition(state.display(at: 4300).summary?.drinks == 1)
        precondition(!state.select(night, session: emptyNight))
        precondition(state.display(at: 4300).summary?.endAction == .leaveNight)
        var member: NightWrite.Object = ["id":"a","memberType":"account","userId":"actor","planRevision":1,
            "leftAt":NSNull(),"planItems":[["id":"p","nightMemberId":"a","archivedAt":NSNull(),"isQuickLog":true]]]
        var snapshot: NightWrite.Object = ["currentUserId":"actor","currentMemberId":"a","members":[member],
            "night":["id":"n","status":"active","endsAt":"2030-01-01T01:00:00+00:00"]]
        precondition(NightWrite.validate(snapshot, tap: tap, now: 5000) == nil)
        precondition(NightWrite.validate(snapshot, tap: tap, now: 9000) == .rejected)
        member["planRevision"] = 2
        snapshot["members"] = [member]
        precondition(NightWrite.validate(snapshot, tap: tap, now: 5000) == .rejected)
        member["drinkLogs"] = [["idempotencyKey":tap.id]]
        snapshot["members"] = [member]
        precondition(NightWrite.validate(snapshot, tap: tap, now: 5000) == .saved)
        snapshot["currentUserId"] = "other"
        precondition(NightWrite.validate(snapshot, tap: tap, now: 5000) == .rejected)
    }
default: fatalError()
}
print("Passed", CommandLine.arguments[2])
