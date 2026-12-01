import Foundation
#if canImport(ActivityKit)
import ActivityKit
#endif

/// Kleiner Datenauszug, den die App für Widgets in die App Group schreibt.
struct WidgetSnapshot: Codable {
    var updatedAt: Date
    var readinessScore: Double?
    var readinessLabel: String
    var nextEventTitle: String?
    var nextEventDate: Date?
    var todayDone: Int
    var todayTotal: Int
    var weekDone: Int
    var weekTotal: Int
    var isDemo: Bool

    static let placeholder = WidgetSnapshot(updatedAt: Date(), readinessScore: nil, readinessLabel: "Noch keine Daten",
                                            nextEventTitle: nil, nextEventDate: nil, todayDone: 0, todayTotal: 0,
                                            weekDone: 0, weekTotal: 0, isDemo: false)
}

enum SharedStore {
    /// Aus der Info.plist (abgeleitet von KEEPER_BUNDLE_ID), damit App und Widget dieselbe Gruppe nutzen.
    static let appGroup = Bundle.main.object(forInfoDictionaryKey: "KeeperAppGroup") as? String ?? "group.de.keeperperformance.app"
    private static let key = "widgetSnapshot"

    static func save(_ snapshot: WidgetSnapshot) {
        guard let defaults = UserDefaults(suiteName: appGroup),
              let data = try? JSONEncoder().encode(snapshot) else { return }
        defaults.set(data, forKey: key)
    }

    static func load() -> WidgetSnapshot {
        guard let defaults = UserDefaults(suiteName: appGroup), let data = defaults.data(forKey: key),
              let s = try? JSONDecoder().decode(WidgetSnapshot.self, from: data) else { return .placeholder }
        return s
    }
}

#if canImport(ActivityKit) && os(iOS)
/// Live Activity während eines Trainings (Sperrbildschirm / Dynamic Island).
struct WorkoutActivityAttributes: ActivityAttributes {
    struct ContentState: Codable, Hashable {
        var exerciseName: String
        var setInfo: String
        var restEndsAt: Date?
        var isPaused: Bool
    }
    var workoutName: String
}
#endif

extension Locale {
    /// Die App ist durchgehend deutsch: Datum, Uhrzeit und Dezimalkomma unabhängig von der Geräteregion.
    static let keeper = Locale(identifier: "de_DE")
}
