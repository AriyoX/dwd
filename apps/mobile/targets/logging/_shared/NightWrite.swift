import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

struct NightAccess: Codable {
    let owner: String
    let url: String
    let apiKey: String
    let token: String
    let expires: Double
}

enum NightWrite {
    typealias Object = [String: Any]
    enum Outcome { case saved, pending, review, rejected }
    enum Failure: Error { case connection, unavailable }
    struct WriteResult {
        let outcome: Outcome
        var receipt: LiveReceipt? = nil
    }

    private static func parseDate(_ value: String) -> Date? {
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return formatter.date(from: value) ?? ISO8601DateFormatter().date(from: value)
    }

    private static func receipt(_ log: Object, tap: LogTap) -> LiveReceipt? {
        guard !(log["deletedAt"] is String) else { return nil }
        let consumedAt = (log["consumedAt"] as? String).flatMap { parseDate($0) }
        let time = consumedAt.map { $0.timeIntervalSince1970 * 1000 } ?? tap.time
        return LiveReceipt(id: tap.id, kind: tap.kind, time: time,
                           ethanolGrams: log["ethanolGrams"] as? Double,
                           acceptedAt: Date().timeIntervalSince1970 * 1000)
    }

    static func validate(_ response: Object, tap: LogTap, now: Double) -> Outcome? {
        let t = tap.target
        guard t.scope == "night", let member = t.member, let revision = t.revision,
              response["currentUserId"] as? String == t.owner,
              response["currentMemberId"] as? String == member,
              let night = response["night"] as? Object, night["id"] as? String == t.destination,
              let m = (response["members"] as? [Object])?.first(where: { $0["id"] as? String == member }),
              m["userId"] as? String == t.owner, m["memberType"] as? String == "account"
        else { return .rejected }
        let logs = (m["drinkLogs"] as? [Object] ?? []) + (m["waterLogs"] as? [Object] ?? [])
        if logs.contains(where: { $0["idempotencyKey"] as? String == tap.id }) { return .saved }
        guard m["leftAt"] is NSNull, night["status"] as? String == "active",
              let end = night["endsAt"] as? String, now < t.expires else { return .rejected }
        guard let endsAt = parseDate(end),
              endsAt.timeIntervalSince1970 * 1000 > now else { return .rejected }
        if tap.kind == "chaser" { return nil }
        guard tap.kind == "drink", !t.needsReview, let plan = t.plan,
              m["planRevision"] as? Int == revision,
              let items = m["planItems"] as? [Object] else { return .rejected }
        let active = items.filter { $0["archivedAt"] is NSNull }
        let choices = active.filter { $0["isQuickLog"] as? Bool == true }
        guard choices.count <= 1, let selected = choices.first ?? active.first,
              selected["id"] as? String == plan, selected["nightMemberId"] as? String == member,
              (selected["sharedBottleId"] as? String) == t.bottle else { return .rejected }
        if let id = t.bottle {
            guard let bottle = (response["sharedBottles"] as? [Object])?.first(where: { $0["id"] as? String == id }),
                  bottle["closedAt"] is NSNull,
                  (bottle["access"] as? String == "everyone" ||
                    (bottle["allowedMemberIds"] as? [String])?.contains(member) == true),
                  (bottle["joinedMemberIds"] as? [String])?.contains(member) == true,
                  let left = bottle["remainingMl"] as? Double, let size = selected["volumeMl"] as? Double,
                  left >= size else { return .rejected }
        }
        return nil
    }

    static func send(_ tap: LogTap, credentials: NightAccess, current: () -> Bool) async -> WriteResult {
        let t = tap.target
        guard let member = t.member, credentials.owner == t.owner, let url = URL(string: credentials.url),
              url.scheme == "https", url.host != nil else { return WriteResult(outcome: .rejected) }
        func rpc(_ name: String, _ params: Object) async throws -> Object {
            guard current(), credentials.expires > Date().timeIntervalSince1970 * 1000 else {
                throw Failure.connection
            }
            var request = URLRequest(url: url.appendingPathComponent("rest/v1/rpc/" + name))
            request.timeoutInterval = 4
            request.httpMethod = "POST"
            request.httpBody = try JSONSerialization.data(withJSONObject: params)
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            request.setValue(credentials.apiKey, forHTTPHeaderField: "apikey")
            request.setValue("Bearer " + credentials.token, forHTTPHeaderField: "Authorization")
            let session = URLSession(configuration: .ephemeral)
            defer { session.finishTasksAndInvalidate() }
            let (data, response) = try await session.data(for: request)
            let status = (response as? HTTPURLResponse)?.statusCode ?? 0
            if status == 403 || status == 400 { throw Failure.unavailable }
            guard status == 200, let result = try JSONSerialization.jsonObject(with: data) as? Object
            else { throw Failure.connection }
            return result
        }
        do {
            let fresh = try await rpc("get_night_snapshot", ["p_night_id": t.destination])
            if let outcome = validate(fresh, tap: tap, now: Date().timeIntervalSince1970 * 1000) {
                guard outcome == .saved else { return WriteResult(outcome: outcome) }
                let actor = (fresh["members"] as? [Object])?.first { $0["id"] as? String == member }
                let logs = actor?[tap.kind == "chaser" ? "waterLogs" : "drinkLogs"] as? [Object] ?? []
                let log = logs.first { $0["idempotencyKey"] as? String == tap.id }
                return WriteResult(outcome: .saved, receipt: log.flatMap { receipt($0, tap: tap) })
            }
            let date = ISO8601DateFormatter()
            date.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
            var params: Object = [
                "p_target_member_id": member, "p_idempotency_key": tap.id,
                "p_consumed_at": date.string(from: Date(timeIntervalSince1970: tap.time / 1000))
            ]
            if tap.kind == "drink" {
                params["p_plan_item_id"] = t.plan
                params["p_ack_plan_exceeded"] = false
                params["p_ack_after_end"] = false
            }
            let result = try await rpc(tap.kind == "drink" ? "log_drink" : "log_water", params)
            switch result["status"] as? String {
            case "created", "duplicate":
                guard let log = result["log"] as? Object, log["idempotencyKey"] as? String == tap.id,
                      log["nightMemberId"] as? String == member else { return WriteResult(outcome: .pending) }
                return WriteResult(outcome: .saved, receipt: receipt(log, tap: tap))
            case "confirmation_required": return WriteResult(outcome: .review)
            case "permanently_rejected": return WriteResult(outcome: .rejected)
            default: return WriteResult(outcome: .pending)
            }
        } catch Failure.unavailable { return WriteResult(outcome: .rejected) }
        catch { return WriteResult(outcome: .pending) }
    }
}
