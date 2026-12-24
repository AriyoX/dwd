import Foundation

// All mutating intents run in the host via LiveActivityIntent. Only the redacted
// presentation is shared. No React runtime or network is required for a commit.
struct LogTarget: Codable, Equatable {
    let owner: String
    let scope: String
    let destination: String
    let member: String?
    let revision: Int?
    let plan: String?
    let bottle: String?
    let first: Bool
    let expires: Double
    let needsReview: Bool

    func sameSession(_ other: LogTarget) -> Bool {
        owner == other.owner && scope == other.scope && destination == other.destination &&
        member == other.member
    }

    func matches(_ other: LogTarget) -> Bool {
        sameSession(other) && plan == other.plan && revision == other.revision &&
        bottle == other.bottle && needsReview == other.needsReview
    }
}

struct LogTap: Codable {
    let id: String
    let target: LogTarget
    let kind: String
    let time: Double
    var claimed = false
    var review = false
}

enum LiveEndAction: String, Codable, Hashable {
    case endNight, leaveNight, finishSession
}

// Only this summary can leave the host in an ActivityKit content update.
struct LiveSummary: Codable, Hashable {
    let startedAt: Double?
    let drinks: Int
    let chasers: Int
    let lastDrinkAt: Double?
    let planProgress: Double?
    let plannedDrinks: Int?
    let suggestChaser: Bool
    let pending: Bool
    let endAction: LiveEndAction?
}

struct LiveReceipt: Codable, Equatable {
    let id: String
    let kind: String
    let time: Double
    let ethanolGrams: Double?
    let acceptedAt: Double
}

// A projection of the current Quick Log or the signed-in member's night.
// Entry IDs and receipt reconciliation stay in the protected host journal.
struct LiveSession: Codable, Equatable {
    var startedAt: Double?
    var drinks: Int
    var chasers: Int
    var lastDrinkAt: Double?
    var lastChaserAt: Double?
    var planGrams: Double?
    var plannedDrinks: Int?
    var loggedGrams: Double?
    var endAction: LiveEndAction?
    var pending: Bool
    var entryIds: [String]
    var readAt: Double?

    func summary(adding receipts: [LiveReceipt], night: Bool, pendingSync: Bool) -> LiveSummary {
        var value = self
        var known = Set(entryIds)
        for receipt in receipts where known.insert(receipt.id).inserted {
            if !night {
                value.startedAt = min(value.startedAt ?? receipt.time, receipt.time)
            }
            if receipt.kind == "chaser" {
                value.chasers += 1
                value.lastChaserAt = max(value.lastChaserAt ?? receipt.time, receipt.time)
            } else {
                value.drinks += 1
                value.lastDrinkAt = max(value.lastDrinkAt ?? receipt.time, receipt.time)
                if let logged = value.loggedGrams, let grams = receipt.ethanolGrams {
                    value.loggedGrams = logged + grams
                } else {
                    value.loggedGrams = nil
                }
            }
        }
        let progress = value.planGrams.flatMap { plan -> Double? in
            guard plan > 0, let logged = value.loggedGrams else { return nil }
            return logged / plan
        }
        let suggestChaser = value.lastDrinkAt.map { $0 > (value.lastChaserAt ?? 0) } ?? false
        return LiveSummary(startedAt: value.startedAt, drinks: value.drinks, chasers: value.chasers,
                           lastDrinkAt: value.lastDrinkAt, planProgress: progress,
                           plannedDrinks: progress == nil ? nil : value.plannedDrinks,
                           suggestChaser: suggestChaser, pending: value.pending || pendingSync,
                           endAction: value.startedAt == nil ? nil : value.endAction)
    }
}

struct LogDisplay: Codable, Hashable {
    var key = ""
    var night = false
    var drink = false
    var review = false
    var expires = 0.0
    var message = ""
    var until = 0.0
    var undo: String?
    var summary: LiveSummary?
}

struct LogJournal: Codable {
    var target: LogTarget?
    var key = ""
    var queue = [LogTap]()
    var live = false
    var started: String?
    var last: String?
    var lastKind = ""
    var lastAt = 0.0
    var feedback = ""
    var until = 0.0
    var session: LiveSession?
    var receipts: [LiveReceipt]?

    @discardableResult
    mutating func select(_ next: LogTarget?, session incoming: LiveSession? = nil) -> Bool {
        let same = next.map { target?.sameSession($0) == true } ?? false
        if same, let incoming, let readAt = session?.readAt,
           (incoming.readAt ?? 0) < readAt {
            return false
        }
        let changed = target != next || (incoming != nil && incoming != session)
        if !changed { return false }
        if !same {
            session = nil
            receipts = nil
        }
        if target != next && next.map({ target?.matches($0) == true }) != true {
            key = next == nil ? "" : UUID().uuidString
            feedback = ""
            last = nil
            lastKind = ""
            lastAt = 0
        }
        target = next
        if let incoming, next != nil {
            session = incoming
            let known = Set(incoming.entryIds)
            // A read started after a confirmed write also resolves a receipt that
            // was removed on the server before it appeared in a snapshot.
            receipts = receipts?.filter {
                !known.contains($0.id) && $0.acceptedAt > (incoming.readAt ?? 0)
            }
        }
        return true
    }

    mutating func confirm(_ receipt: LiveReceipt, for tap: LogTap) {
        guard tap.target.scope == "night", target?.sameSession(tap.target) == true,
              receipt.id == tap.id, receipt.kind == tap.kind,
              session?.entryIds.contains(receipt.id) != true,
              receipt.acceptedAt > (session?.readAt ?? 0) else { return }
        var existing = receipts ?? []
        if !existing.contains(where: { $0.id == receipt.id }) {
            existing.append(receipt)
            receipts = existing
        }
    }

    mutating func report(_ message: String, now: Double) {
        feedback = message
        until = now + 12000
    }

    func display(at now: Double) -> LogDisplay {
        let message = now < until ? feedback : ""
        let feedbackUntil = now < until ? until : 0
        guard let t = target, now < t.expires else {
            return LogDisplay(message: message, until: feedbackUntil)
        }
        let undo = queue.last { $0.id == last && !$0.claimed && $0.target.scope != "night" }
        let related = queue.filter { $0.target.sameSession(t) }
        let night = t.scope == "night"
        let additions = night ? (receipts ?? []) : related.map {
            LiveReceipt(id: $0.id, kind: $0.kind, time: $0.time, ethanolGrams: nil, acceptedAt: $0.time)
        }
        let pendingSync = night && related.contains { session?.entryIds.contains($0.id) != true }
        let summary = session?.summary(adding: additions, night: night, pendingSync: pendingSync)
        return LogDisplay(key: key, night: t.scope == "night", drink: t.scope != "night" || t.plan != nil,
                          review: t.needsReview || related.contains { $0.review }, expires: t.expires,
                          message: message, until: feedbackUntil,
                          undo: now < until ? undo?.id : nil, summary: summary)
    }

    mutating func tap(_ kind: String, key rendered: String, now: Double) -> LogTap? {
        guard let t = target, key == rendered, now < t.expires else { return nil }
        if kind.hasPrefix("undo:") {
            guard let id = display(at: now).undo, kind == "undo:" + id else { return nil }
            queue.removeAll { $0.id == id }
            last = nil
            report("Undone", now: now)
            return nil
        }
        let night = t.scope == "night"
        guard kind == "chaser" || (kind == "drink" && (!night || (t.plan != nil && !t.needsReview))) ||
                (kind == "shot" && !night) else { return nil }
        if kind == lastKind && now - lastAt < 600 { return nil }
        let action = LogTap(id: UUID().uuidString.lowercased(), target: t, kind: kind, time: now)
        queue.append(action)
        last = action.id
        lastAt = now
        lastKind = kind
        report(night ? "Pending" : "Saved on device", now: now)
        return action
    }
}

final class LogFile {
    private let url: URL
    private let lock = NSLock()
    init(_ url: URL) { self.url = url }

    @discardableResult
    func update<T>(_ work: (inout LogJournal) throws -> T) throws -> T {
        lock.lock()
        defer { lock.unlock() }
        let old = try FileManager.default.fileExists(atPath: url.path) ? Data(contentsOf: url) : nil
        var state = try old.map { try JSONDecoder().decode(LogJournal.self, from: $0) } ?? LogJournal()
        let value = try work(&state)
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.sortedKeys]
        let data = try encoder.encode(state)
        if old != data {
            #if os(iOS)
            try data.write(to: url, options: [.atomic, .completeFileProtection])
            #else
            try data.write(to: url, options: .atomic)
            #endif
        }
        return value
    }
}
