import ActivityKit
import Foundation

@objc(DWDLogging)
final class DWDLogging: NSObject {
    @objc static func requiresMainQueueSetup() -> Bool { false }

    // Synchronous for the short read / commit / acknowledge handoff on the JS thread.
    // Network I/O is never performed while the journal is locked.
    @objc func exchange(_ input: String) -> String {
        do {
            let request = try JSONDecoder().decode(Request.self, from: Data(input.utf8))
            var changed = false
            let result = try Logging.store.update { journal -> Response in
                switch request.operation {
                case "auth":
                    if journal.target?.owner != request.owner { journal.select(nil) }
                    Logging.write(try request.access.map { try JSONEncoder().encode($0) }, shared: false)
                    changed = true
                case "select":
                    changed = journal.select(request.target, session: request.session)
                case "update":
                    // Background screens may refresh the selected session, but cannot
                    // change the user's widget destination.
                    if let target = request.target, journal.target?.sameSession(target) == true {
                        changed = journal.select(target, session: request.session)
                    } else if request.target == nil, journal.target?.scope == "night",
                              journal.target?.destination == request.id, journal.target?.owner == request.owner,
                              (request.readAt ?? 0) >= (journal.session?.readAt ?? 0) {
                        changed = journal.select(nil)
                    }
                case "retire":
                    if journal.target?.destination == request.id {
                        journal.select(nil)
                        changed = true
                    }
                case "live":
                    journal.live = request.enabled == true
                    journal.started = nil
                    changed = true
                case "claim":
                    for i in journal.queue.indices where journal.queue[i].target.owner == request.owner {
                        if !journal.queue[i].claimed {
                            journal.queue[i].claimed = true
                            changed = true
                        }
                    }
                case "ack":
                    if let receipt = request.receipt,
                       let tap = journal.queue.first(where: { $0.id == request.id && $0.target.owner == request.owner }) {
                        journal.confirm(receipt, for: tap)
                    }
                    journal.queue.removeAll { $0.id == request.id && $0.target.owner == request.owner }
                    if journal.last == request.id {
                        journal.report(request.message ?? "Saved on device", now: Logging.now)
                    }
                    changed = true
                case "refresh": changed = true
                default: break
                }
                return Response(target: journal.target, key: journal.key, live: journal.live,
                                allowed: ActivityAuthorizationInfo().areActivitiesEnabled,
                                taps: request.operation == "claim" ? journal.queue.filter { $0.target.owner == request.owner } : [])
            }
            if changed { Task { await Logging.publish(start: true) } }
            return String(decoding: try JSONEncoder().encode(result), as: UTF8.self)
        } catch { return "" }
    }

    private struct Request: Decodable {
        let operation: String
        let owner: String?
        let id: String?
        let access: NightAccess?
        let target: LogTarget?
        let session: LiveSession?
        let enabled: Bool?
        let message: String?
        let receipt: LiveReceipt?
        let readAt: Double?
    }
    private struct Response: Encodable {
        let target: LogTarget?
        let key: String
        let live: Bool
        let allowed: Bool
        let taps: [LogTap]
    }
}
