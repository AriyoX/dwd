import ActivityKit
import AppIntents
import Foundation
import Security
import WidgetKit

struct DWDActivity: ActivityAttributes {
    typealias ContentState = LogDisplay
    let key: String
}

enum Logging {
    static var now: Double { Date().timeIntervalSince1970 * 1000 }
    static let store: LogFile = {
        let directory = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        try? FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        let url = directory.appendingPathComponent("dwd-logging-v1.json")
        return LogFile(url)
    }()

    // A separate access group carries only a nonce, available actions and feedback.
    // The default (first) access group is always the original app's private group.
    static func query(shared: Bool) -> [String: Any] {
        var result: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: "com.dwd.app.logging.v1",
            kSecAttrAccount as String: shared ? "display" : "night-access"
        ]
        if shared { result[kSecAttrAccessGroup as String] = Bundle.main.object(forInfoDictionaryKey: "DWDDisplayGroup") }
        return result
    }

    static func read<T: Decodable>(_ type: T.Type, shared: Bool) -> T? {
        var request = query(shared: shared)
        request[kSecReturnData as String] = true
        var item: CFTypeRef?
        guard SecItemCopyMatching(request as CFDictionary, &item) == errSecSuccess, let data = item as? Data
        else { return nil }
        return try? JSONDecoder().decode(type, from: data)
    }

    @discardableResult
    static func write(_ data: Data?, shared: Bool) -> Bool {
        let request = query(shared: shared)
        guard let data else {
            let status = SecItemDelete(request as CFDictionary)
            return status == errSecSuccess || status == errSecItemNotFound
        }
        let attributes: [String: Any] = [
            kSecValueData as String: data, kSecAttrAccessible as String: kSecAttrAccessibleWhenUnlockedThisDeviceOnly
        ]
        let status = SecItemUpdate(request as CFDictionary, attributes as CFDictionary)
        if status != errSecItemNotFound { return status == errSecSuccess }
        return SecItemAdd(request.merging(attributes) { _, new in new } as CFDictionary, nil) == errSecSuccess
    }

    @MainActor private static var publishing: Task<Void, Never>?

    @MainActor static func publish(start: Bool = false) async {
        // Native intents and foreground synchronisation share the same activity.
        // Read the latest journal after the previous content update completes.
        let previous = publishing
        let task = Task { @MainActor in
            await previous?.value
            await publishCurrent(start: start)
        }
        publishing = task
        await task.value
    }

    @MainActor private static func publishCurrent(start: Bool) async {
        guard let journal = try? store.update({ $0 }) else { return }
        let display = journal.display(at: now)
        var widgetDisplay = display
        widgetDisplay.summary = nil
        if read(LogDisplay.self, shared: true) != widgetDisplay {
            write(try? JSONEncoder().encode(widgetDisplay), shared: true)
            WidgetCenter.shared.reloadTimelines(ofKind: "DWDLogging")
        }
        let content = ActivityContent(state: display, staleDate: Date(timeIntervalSince1970: display.expires / 1000))
        var found = false
        for activity in Activity<DWDActivity>.activities {
            if !journal.live || display.key.isEmpty || activity.attributes.key != display.key {
                await activity.end(nil, dismissalPolicy: .immediate)
            } else {
                found = true
                if activity.content.state != display || activity.content.staleDate != content.staleDate {
                    await activity.update(content)
                }
            }
        }
        guard start, !found, journal.live, !display.key.isEmpty, journal.started != display.key,
              ActivityAuthorizationInfo().areActivitiesEnabled else { return }
        // Remember the request, so dismissal never restarts it on foreground updates.
        try? store.update { state in
            guard state.key == display.key, state.live, state.started != display.key else { return }
            _ = try Activity<DWDActivity>.request(attributes: DWDActivity(key: display.key), content: content, pushType: nil)
            state.started = display.key
        }
    }

    static func perform(_ kind: String, key: String) async {
        guard Bundle.main.bundleIdentifier == "com.dwd.app" else { return }
        do {
            let tap = try store.update { $0.tap(kind, key: key, now: now) }
            await publish()
            guard let tap, tap.target.scope == "night", let access = read(NightAccess.self, shared: false),
                  access.owner == tap.target.owner else { return }
            let result = await NightWrite.send(tap, credentials: access) {
                (try? store.update { $0.key == key && $0.queue.contains(where: { $0.id == tap.id && !$0.claimed }) }) == true
            }
            try store.update { journal in
                guard let index = journal.queue.firstIndex(where: { $0.id == tap.id && !$0.claimed }) else { return }
                let message: String
                switch result.outcome {
                case .saved:
                    if let receipt = result.receipt { journal.confirm(receipt, for: tap) }
                    journal.queue.remove(at: index)
                    message = "Saved"
                case .pending:
                    message = "Pending"
                case .review:
                    journal.queue[index].review = true
                    message = "Open DWD to review"
                case .rejected:
                    journal.queue[index].review = true
                    if journal.key == key {
                        journal.select(nil)
                        journal.report("Check DWD", now: now)
                    }
                    message = "Check DWD"
                }
                if journal.last == tap.id { journal.report(message, now: now) }
            }
            await publish()
        } catch {
            var display = read(LogDisplay.self, shared: true) ?? LogDisplay()
            display.message = "Check DWD"
            display.until = now + 12000
            display.undo = nil
            write(try? JSONEncoder().encode(display), shared: true)
            WidgetCenter.shared.reloadTimelines(ofKind: "DWDLogging")
        }
    }
}

@available(iOS 17.0, *)
struct DWDLogIntent: LiveActivityIntent {
    static var title: LocalizedStringResource = "Log with DWD"
    static var isDiscoverable: Bool = false
    static var openAppWhenRun: Bool = false
    static var authenticationPolicy: IntentAuthenticationPolicy = .requiresAuthentication
    @Parameter(title: "Destination") var key: String
    @Parameter(title: "Action") var kind: String
    init() {}
    init(_ action: String, _ destination: String) {
        self.kind = action
        self.key = destination
    }
    func perform() async throws -> some IntentResult {
        await Logging.perform(kind, key: key)
        return .result()
    }
}
