import WidgetKit
import SwiftUI
#if canImport(ActivityKit)
import ActivityKit
#endif

// Widgets lesen nur den kleinen Datenauszug, den die App in die App Group schreibt.

struct SnapshotEntry: TimelineEntry {
    let date: Date
    let snapshot: WidgetSnapshot
}

struct SnapshotProvider: TimelineProvider {
    func placeholder(in context: Context) -> SnapshotEntry { SnapshotEntry(date: Date(), snapshot: .placeholder) }
    func getSnapshot(in context: Context, completion: @escaping (SnapshotEntry) -> Void) {
        completion(SnapshotEntry(date: Date(), snapshot: SharedStore.load()))
    }
    func getTimeline(in context: Context, completion: @escaping (Timeline<SnapshotEntry>) -> Void) {
        let entry = SnapshotEntry(date: Date(), snapshot: SharedStore.load())
        completion(Timeline(entries: [entry], policy: .after(Date().addingTimeInterval(30 * 60))))
    }
}

private let neon = Color(red: 0.486, green: 1.0, blue: 0.31)

struct ReadinessWidgetView: View {
    @Environment(\.widgetFamily) private var family
    var entry: SnapshotEntry

    var body: some View {
        let s = entry.snapshot
        VStack(alignment: .leading, spacing: 6) {
            HStack {
                Image(systemName: "figure.handball").foregroundStyle(neon)
                Text(s.isDemo ? "Keeper · DEMO" : "Keeper").font(.caption.bold())
            }
            HStack(alignment: .firstTextBaseline, spacing: 2) {
                Text(s.readinessScore.map { "\(Int($0))" } ?? "–").font(.system(size: 34, weight: .bold, design: .rounded))
                Text("/100").font(.caption2).foregroundStyle(.secondary)
            }
            Text(s.readinessLabel).font(.caption).foregroundStyle(.secondary).lineLimit(1)
            if family != .systemSmall {
                Divider()
                if let title = s.nextEventTitle, let date = s.nextEventDate {
                    Label { Text("\(title) · \(date.formatted(.dateTime.weekday(.abbreviated).hour().minute().locale(.keeper)))") } icon: { Image(systemName: "calendar") }
                        .font(.caption)
                }
                Text("Heute \(s.todayDone)/\(s.todayTotal) · Woche \(s.weekDone)/\(s.weekTotal)").font(.caption2).foregroundStyle(.secondary)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .containerBackground(for: .widget) { Color(red: 0.1, green: 0.11, blue: 0.12) }
        .foregroundStyle(.white)
    }
}

struct ReadinessWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "KeeperReadiness", provider: SnapshotProvider()) { entry in
            ReadinessWidgetView(entry: entry)
        }
        .configurationDisplayName("Regeneration & Plan")
        .description("Erholungswert, nächster Termin und Tagesfortschritt.")
        .supportedFamilies([.systemSmall, .systemMedium, .accessoryRectangular])
    }
}

#if canImport(ActivityKit)
struct WorkoutLiveActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: WorkoutActivityAttributes.self) { context in
            HStack {
                VStack(alignment: .leading) {
                    Text(context.attributes.workoutName).font(.caption).foregroundStyle(.secondary)
                    Text(context.state.exerciseName).font(.headline)
                    Text(context.state.isPaused ? "Pausiert" : context.state.setInfo).font(.caption)
                }
                Spacer()
                if let end = context.state.restEndsAt, end > Date() {
                    VStack {
                        Text("Pause").font(.caption2)
                        Text(timerInterval: Date()...end, countsDown: true).font(.title2.monospacedDigit().bold()).frame(width: 70)
                    }
                }
            }
            .padding()
            .activityBackgroundTint(Color.black.opacity(0.8))
            .activitySystemActionForegroundColor(neon)
        } dynamicIsland: { context in
            DynamicIsland {
                DynamicIslandExpandedRegion(.leading) { Image(systemName: "figure.strengthtraining.traditional").foregroundStyle(neon) }
                DynamicIslandExpandedRegion(.center) { Text(context.state.exerciseName).font(.headline).lineLimit(1) }
                DynamicIslandExpandedRegion(.trailing) {
                    if let end = context.state.restEndsAt, end > Date() {
                        Text(timerInterval: Date()...end, countsDown: true).monospacedDigit().frame(width: 56)
                    }
                }
                DynamicIslandExpandedRegion(.bottom) { Text(context.state.setInfo).font(.caption) }
            } compactLeading: {
                Image(systemName: "dumbbell.fill").foregroundStyle(neon)
            } compactTrailing: {
                if let end = context.state.restEndsAt, end > Date() {
                    Text(timerInterval: Date()...end, countsDown: true).monospacedDigit().frame(width: 40)
                } else {
                    Text(context.state.isPaused ? "II" : "▶︎")
                }
            } minimal: {
                Image(systemName: "dumbbell.fill").foregroundStyle(neon)
            }
        }
    }
}
#endif

@main
struct KeeperWidgetBundle: WidgetBundle {
    var body: some Widget {
        ReadinessWidget()
        #if canImport(ActivityKit)
        WorkoutLiveActivity()
        #endif
    }
}
