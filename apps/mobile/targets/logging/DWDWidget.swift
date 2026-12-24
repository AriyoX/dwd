import ActivityKit
import SwiftUI
import WidgetKit

private let openDWD = URL(string: "dwd:///widget")!
private let plum = Color(red: 0.34, green: 0.04, blue: 0.15)
private let cream = Color(red: 0.99, green: 0.95, blue: 0.90)
private let rose = Color(red: 1.00, green: 0.79, blue: 0.82)
private let burgundy = Color(red: 0.17, green: 0.07, blue: 0.11)
private let blush = Color(red: 1, green: 0.72, blue: 0.80)
private let islandControl = Color.white.opacity(0.14)

private struct Entry: TimelineEntry {
    let date: Date
    let value: LogDisplay
}

private struct Provider: TimelineProvider {
    func placeholder(in context: Context) -> Entry {
        Entry(date: Date(), value: LogDisplay(key: "example", drink: true, expires: Logging.now + 3600000))
    }

    func getSnapshot(in context: Context, completion: @escaping (Entry) -> Void) {
        completion(context.isPreview ? placeholder(in: context) : current())
    }

    private func current() -> Entry {
        let data = Logging.read(LogDisplay.self, shared: true) ?? LogDisplay()
        return Entry(date: Date(), value: data.expires > Logging.now || data.until > Logging.now ? data : LogDisplay())
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<Entry>) -> Void) {
        let entry = current()
        var entries = [entry]
        var data = entry.value
        if data.until > Logging.now && (data.key.isEmpty || data.until < data.expires) {
            data.message = ""
            data.undo = nil
            entries.append(Entry(date: Date(timeIntervalSince1970: data.until / 1000), value: data))
        }
        if data.expires > Logging.now {
            entries.append(Entry(date: Date(timeIntervalSince1970: data.expires / 1000), value: LogDisplay()))
        }
        completion(Timeline(entries: entries, policy: .after(Date().addingTimeInterval(900))))
    }
}

private struct Controls: View {
    let data: LogDisplay
    @Environment(\.dynamicTypeSize) private var size

    @available(iOS 17.0, *)
    private func action(_ label: String, _ kind: String, primary: Bool = false) -> some View {
        Button(intent: DWDLogIntent(kind, data.key)) {
            Text(label).font(.subheadline.weight(.semibold)).lineLimit(2).minimumScaleFactor(0.78)
                .frame(maxWidth: .infinity, minHeight: 44)
                .foregroundStyle(plum).background(primary ? rose : cream, in: Capsule())
        }.buttonStyle(.plain)
    }

    var body: some View {
        let active = !data.key.isEmpty && data.expires > Logging.now
        let feedback = data.until > Logging.now
        VStack(alignment: .leading, spacing: 12) {
            HStack(spacing: 8) {
                Text("dwd").font(.title3.bold()).foregroundStyle(rose)
                if active {
                    if data.night {
                        Text("Until \(Date(timeIntervalSince1970: data.expires / 1000), style: .time)")
                            .font(.headline).privacySensitive()
                    } else {
                        Text("Quick Log").font(.headline)
                    }
                }
                Spacer(minLength: 0)
                if feedback {
                    Text(data.message).font(.caption.bold()).lineLimit(2)
                    if #available(iOS 17.0, *), let undo = data.undo {
                        Button("Undo", intent: DWDLogIntent("undo:" + undo, data.key))
                            .font(.caption.bold()).tint(rose)
                    }
                }
            }
            if #available(iOS 17.0, *), active {
                HStack(spacing: 7) {
                    if data.review {
                        Link(destination: openDWD) {
                            Text("Review").font(.subheadline.bold()).frame(maxWidth: .infinity, minHeight: 44)
                                .foregroundStyle(plum).background(rose, in: Capsule())
                        }
                    } else if data.drink {
                        action("Log drink", "drink", primary: true)
                    }
                    if !data.night && !size.isAccessibilitySize { action("Shot", "shot") }
                    action("Chaser", "chaser")
                }
            } else {
                Link(active ? "Open DWD to log" : "Choose a session in DWD", destination: openDWD)
                    .font(.headline).frame(minHeight: 44)
            }
        }.foregroundStyle(cream)
    }
}

private struct HomeWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "DWDLogging", provider: Provider()) { entry in
            if #available(iOS 17.0, *) {
                Controls(data: entry.value).widgetURL(openDWD).containerBackground(for: .widget) { plum }
            } else {
                Controls(data: entry.value).padding().frame(maxWidth: .infinity, maxHeight: .infinity)
                    .background(plum).widgetURL(openDWD)
            }
        }.configurationDisplayName("DWD").description("Log in your current session.")
            .supportedFamilies([.systemMedium])
    }
}

private struct DrinkGlass: View {
    let size: CGFloat

    var body: some View {
        Path { p in
            let s = size / 24
            func point(_ x: CGFloat, _ y: CGFloat) -> CGPoint { CGPoint(x: x * s, y: y * s) }
            p.move(to: point(2, 5))
            p.addLine(to: point(22, 5))
            p.addLine(to: point(12, 15))
            p.closeSubpath()
            p.move(to: point(12, 15))
            p.addLine(to: point(12, 22))
            p.move(to: point(7.5, 22))
            p.addLine(to: point(16.5, 22))
            p.move(to: point(6, 9))
            p.addLine(to: point(18, 9))
            p.move(to: point(13, 9))
            p.addLine(to: point(19, 1.5))
        }
        .stroke(style: StrokeStyle(lineWidth: max(1, size * 0.068), lineCap: .round, lineJoin: .round))
        .frame(width: size, height: size)
        .accessibilityHidden(true)
    }
}

private struct LiveWordmark: View {
    let width: CGFloat

    var body: some View {
        Image("DWDWordmark").renderingMode(.template).resizable().scaledToFit()
            .frame(width: width)
            .foregroundStyle(cream)
            .accessibilityLabel("dwd")
    }
}

// WidgetKit advances these text timers even when the app isn't running.
private func elapsed(_ timestamp: Double?, pauseAt: Double? = nil) -> Text {
    guard let timestamp else { return Text("—") }
    let start = Date(timeIntervalSince1970: timestamp / 1000)
    let pause = pauseAt.map { max(start, Date(timeIntervalSince1970: $0 / 1000)) }
    return Text(timerInterval: start...max(start, Date.distantFuture), pauseTime: pause, countsDown: false)
}

private struct LiveStatus: View {
    let data: LogDisplay
    let active: Bool

    private var label: String {
        if !active { return "Check session" }
        if let summary = data.summary, summary.startedAt == nil { return "Ready to log" }
        return "Session active"
    }

    var body: some View {
        Text(label).font(.system(size: 12, weight: .medium))
            .lineLimit(1).minimumScaleFactor(0.82)
            .foregroundStyle(.secondary)
    }
}

private struct LiveDuration: View {
    let data: LogDisplay
    let stale: Bool
    var expanded = false

    var body: some View {
        let duration = elapsed(data.summary?.startedAt, pauseAt: stale ? data.expires : nil)
        VStack(alignment: .trailing, spacing: 0) {
            if expanded {
                Text("Session").font(.system(size: 11, weight: .medium))
                    .foregroundStyle(Color.white.opacity(0.72))
                    .accessibilityHidden(true)
            }
            duration.font(.system(size: expanded ? 19 : 21, weight: .semibold)).monospacedDigit()
                .lineLimit(1).minimumScaleFactor(0.68)
                .multilineTextAlignment(.trailing)
                .frame(maxWidth: expanded ? 82 : 94, alignment: .trailing)
                .foregroundStyle(expanded ? Color.white : cream)
                .accessibilityLabel("Session duration")
                .accessibilityValue(data.summary == nil ? Text("Unavailable") : data.summary?.startedAt == nil ? Text("Not started") : duration)
                .privacySensitive()
        }
    }
}

private struct LiveMetric: View {
    let label: String
    let value: Text
    var accessibleValue: Text? = nil

    var body: some View {
        VStack(alignment: .leading, spacing: 1) {
            Text(label).font(.system(size: 12, weight: .medium))
                .foregroundStyle(.secondary)
                .lineLimit(1).minimumScaleFactor(0.85)
            value.font(.system(size: 20, weight: .semibold)).monospacedDigit()
                .lineLimit(1).minimumScaleFactor(0.75)
                .privacySensitive()
        }
        .multilineTextAlignment(.leading)
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(label)
        .accessibilityValue(accessibleValue ?? value)
        .privacySensitive()
    }
}

private struct LivePlan: View {
    let progress: Double
    let drinks: Int
    let plannedDrinks: Int?

    var body: some View {
        let percentage = progress.formatted(.percent.precision(.fractionLength(0)))
        let label = plannedDrinks.map { "Limit \(drinks) of \($0)" } ?? "Plan \(percentage)"
        HStack(spacing: 10) {
            Text(label).font(.system(size: 12, weight: .medium))
                .monospacedDigit().lineLimit(1)
            GeometryReader { geometry in
                ZStack(alignment: .leading) {
                    Capsule().fill(cream.opacity(0.17))
                    Capsule().fill(rose)
                        .frame(width: geometry.size.width * CGFloat(min(1, max(0, progress))))
                }
            }.frame(height: 6)
        }
        .foregroundStyle(cream)
        .frame(height: 14)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Personal drinking plan")
        .accessibilityValue(label)
        .privacySensitive()
    }
}

private struct LivePill: View {
    let label: String
    var icon: String? = nil
    let fill: Color
    var foreground = plum
    var compact = false

    var body: some View {
        HStack(spacing: 4) {
            if let icon {
                Image(systemName: icon).font(.system(size: compact ? 12 : 14, weight: .medium)).accessibilityHidden(true)
            }
            Text(label).font(.system(size: compact ? 14 : 15, weight: .semibold))
                .lineLimit(1).minimumScaleFactor(0.75)
        }
        .foregroundStyle(foreground)
        .padding(.horizontal, compact ? 6 : 8)
        .frame(maxWidth: .infinity, minHeight: 44)
        .background(fill, in: Capsule())
        .contentShape(Capsule())
    }
}

private struct LivePanel: View {
    let data: LogDisplay
    let stale: Bool
    var expanded = false

    private var active: Bool { !stale && !data.key.isEmpty && data.expires > Logging.now }
    private var summary: LiveSummary? { data.summary }
    private var recentFeedback: Bool {
        data.until > Logging.now && !data.message.isEmpty &&
        (data.undo != nil || (data.message != "Saved" && data.message != "Saved on device"))
    }
    private var hasFeedback: Bool { recentFeedback || (active && summary?.pending == true) }
    private var drinkLabel: String {
        if data.review { return expanded ? "Review" : "Review drink" }
        if !data.drink { return "Choose drink" }
        return expanded ? "Drink" : "Log drink"
    }

    private var metrics: some View {
        let lastDrink = elapsed(summary?.lastDrinkAt, pauseAt: stale ? data.expires : nil)
        let lastValue = summary == nil ? Text("Unavailable") : summary?.lastDrinkAt == nil ? Text("No drinks logged") : lastDrink
        return HStack(spacing: 12) {
            LiveMetric(label: "Drinks", value: Text(summary.map { String($0.drinks) } ?? "—"))
            LiveMetric(label: "Chasers", value: Text(summary.map { String($0.chasers) } ?? "—"))
            LiveMetric(label: "Since last drink", value: lastDrink, accessibleValue: lastValue)
        }.frame(height: 38)
    }

    @ViewBuilder private var feedback: some View {
        let undo = active && recentFeedback ? data.undo : nil
        if recentFeedback {
            HStack(spacing: 8) {
                Text(data.message).font(.system(size: 11, weight: .medium)).lineLimit(1).minimumScaleFactor(0.78)
                if #available(iOS 17.0, *), let undo {
                    Button(intent: DWDLogIntent("undo:" + undo, data.key)) {
                        Text("Undo").font(.system(size: 11, weight: .semibold)).underline()
                            .padding(.horizontal, 8).frame(minHeight: 22)
                    }.buttonStyle(.plain).foregroundStyle(rose)
                }
            }
        } else if active && summary?.pending == true {
            Label("Pending sync", systemImage: "arrow.triangle.2.circlepath")
                .font(.system(size: 11, weight: .medium))
        }
    }

    @ViewBuilder private func logAction(_ kind: String, label: String, icon: String?, fill: Color, foreground: Color, direct: Bool) -> some View {
        let pill = LivePill(label: label, icon: icon, fill: fill, foreground: foreground, compact: expanded)
        let accessibleLabel = kind == "chaser" ? "Log chaser" : data.review ? "Review drink" : direct ? "Log drink" : label
        if #available(iOS 17.0, *), direct {
            Button(intent: DWDLogIntent(kind, data.key)) { pill }.buttonStyle(.plain).accessibilityLabel(accessibleLabel)
        } else {
            Link(destination: openDWD) { pill }.buttonStyle(.plain).accessibilityLabel(accessibleLabel)
        }
    }

    private func endAction(_ action: LiveEndAction) -> some View {
        let label: String
        switch action {
        case .endNight: label = "End night"
        case .leaveNight: label = "Leave night"
        case .finishSession: label = "Finish session"
        }
        let url = URL(string: "dwd:///widget?activityKey=\(data.key)&action=\(action.rawValue)") ?? openDWD
        return Link(destination: url) {
            LivePill(label: label, fill: islandControl, foreground: .white, compact: true)
        }.buttonStyle(.plain)
    }

    @ViewBuilder private var actions: some View {
        if active {
            HStack(spacing: expanded ? 8 : 10) {
                logAction("drink", label: drinkLabel,
                          icon: expanded && data.drink && !data.review ? "plus" : nil,
                          fill: expanded ? islandControl : rose, foreground: expanded ? blush : plum,
                          direct: data.drink && !data.review)
                logAction("chaser", label: "Chaser", icon: expanded ? "plus" : "drop",
                          fill: expanded ? islandControl : cream.opacity(0.12),
                          foreground: expanded ? .white : cream, direct: true)
                if expanded, let action = summary?.endAction { endAction(action) }
            }
        } else {
            Link(destination: openDWD) {
                LivePill(label: "Open dwd", fill: expanded ? islandControl : rose,
                         foreground: expanded ? blush : plum, compact: expanded)
            }.buttonStyle(.plain)
        }
    }

    var body: some View {
        VStack(spacing: expanded ? 5 : 7) {
            if expanded {
                if hasFeedback {
                    feedback
                } else if !active || summary?.startedAt == nil {
                    LiveStatus(data: data, active: active)
                }
            } else {
                HStack(spacing: 8) {
                    LiveWordmark(width: 42)
                    if hasFeedback {
                        feedback
                    } else {
                        LiveStatus(data: data, active: active)
                    }
                    Spacer(minLength: 0)
                    LiveDuration(data: data, stale: stale)
                }.frame(height: 24)
            }
            metrics
            if !expanded, let summary, let progress = summary.planProgress, progress.isFinite {
                LivePlan(progress: progress, drinks: summary.drinks, plannedDrinks: summary.plannedDrinks)
            }
            actions
        }
        .foregroundStyle(expanded ? Color.white : cream)
        .padding(.horizontal, expanded ? 0 : 14)
        .padding(.vertical, expanded ? 0 : 9)
    }
}

private struct CompactDrinks: View {
    let data: LogDisplay

    var body: some View {
        let count = Text(data.summary.map { String($0.drinks) } ?? "—")
        HStack(spacing: 2) {
            DrinkGlass(size: 13).foregroundStyle(blush)
            count.foregroundStyle(cream).monospacedDigit()
        }
        .font(.system(size: 13, weight: .semibold))
        .lineLimit(1).minimumScaleFactor(0.75)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Drinks logged").accessibilityValue(count)
        .privacySensitive()
    }
}

private struct CompactLastDrink: View {
    let data: LogDisplay
    let stale: Bool

    var body: some View {
        if stale {
            Image(systemName: "pause.circle").foregroundStyle(rose).accessibilityLabel("Check session")
        } else {
            let timer = elapsed(data.summary?.lastDrinkAt)
            let time = timer.font(.system(size: 12, weight: .semibold)).monospacedDigit()
                .lineLimit(1).minimumScaleFactor(0.65).multilineTextAlignment(.trailing)
                .frame(width: data.summary?.lastDrinkAt == nil ? 14 : 36, alignment: .trailing).foregroundStyle(cream)
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 2) {
                    Image(systemName: "clock").font(.system(size: 12, weight: .medium)).foregroundStyle(rose)
                    time
                }.fixedSize(horizontal: true, vertical: false)
                time
                Image(systemName: "clock").font(.system(size: 11, weight: .medium)).foregroundStyle(rose)
            }
            .accessibilityElement(children: .ignore)
            .accessibilityLabel("Time since last drink")
            .accessibilityValue(data.summary == nil ? Text("Unavailable") : data.summary?.lastDrinkAt == nil ? Text("No drinks logged") : timer)
            .privacySensitive()
        }
    }
}

private struct LiveWidget: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: DWDActivity.self) { context in
            LivePanel(data: context.state, stale: context.isStale)
                .frame(maxWidth: .infinity)
                .activityBackgroundTint(burgundy).activitySystemActionForegroundColor(cream)
                .widgetURL(openDWD)
        } dynamicIsland: { context in
            DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    LiveWordmark(width: 38)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    LiveDuration(data: context.state, stale: context.isStale, expanded: true)
                }
                DynamicIslandExpandedRegion(.bottom) {
                    LivePanel(data: context.state, stale: context.isStale, expanded: true)
                }
            } compactLeading: {
                if context.isStale {
                    LiveWordmark(width: 26)
                } else {
                    ViewThatFits(in: .horizontal) {
                        HStack(spacing: 4) {
                            LiveWordmark(width: 24)
                            CompactDrinks(data: context.state)
                        }.fixedSize(horizontal: true, vertical: false)
                        CompactDrinks(data: context.state)
                    }
                }
            } compactTrailing: {
                CompactLastDrink(data: context.state, stale: context.isStale)
            } minimal: {
                VStack(spacing: 2) {
                    LiveWordmark(width: 23)
                    if context.isStale {
                        Image(systemName: "pause").font(.system(size: 10)).foregroundStyle(rose).accessibilityLabel("Check session")
                    } else {
                        CompactDrinks(data: context.state)
                    }
                }
            }.widgetURL(openDWD).keylineTint(blush.opacity(0.58))
        }
    }
}

@main
struct DWDWidgets: WidgetBundle {
    var body: some Widget {
        HomeWidget()
        LiveWidget()
    }
}
