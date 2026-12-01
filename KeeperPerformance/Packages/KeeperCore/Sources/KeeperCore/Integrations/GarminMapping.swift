import Foundation

/// Abbildung von Garmin-Health-API-Zusammenfassungen auf `MetricSample`.
///
/// Die Garmin Health API liefert Daten per Push/Ping an einen Server des Entwicklers (nicht direkt an die App).
/// Der optionale Keeper-Relay (siehe `relay/`) speichert diese Zusammenfassungen und gibt sie der App
/// unverändert als JSON weiter. Feldnamen entsprechen der Garmin-Dokumentation (Stand der Entwicklung);
/// nach Freischaltung des Developer-Zugangs gegen die aktuelle Spezifikation prüfen.
/// Unbekannte oder fehlende Felder werden ignoriert – es werden keine Werte geschätzt.
public enum GarminMapping {

    public struct Payload: Decodable {
        public var dailies: [Daily]?
        public var sleeps: [Sleep]?
        public var hrv: [HRV]?
        public var bodyComps: [BodyComp]?
        public var userMetrics: [UserMetrics]?
        public var stressDetails: [StressDetails]?
        public var activities: [Activity]?
    }

    public struct Daily: Decodable {
        public var summaryId: String?
        public var calendarDate: String?
        public var startTimeInSeconds: Int?
        public var steps: Int?
        public var activeKilocalories: Double?
        public var restingHeartRateInBeatsPerMinute: Double?
        public var averageStressLevel: Double?
        public var bodyBatteryChargedValue: Double?
        public var bodyBatteryDrainedValue: Double?
    }

    public struct Sleep: Decodable {
        public struct Score: Decodable { public var value: Double? }
        public var summaryId: String?
        public var calendarDate: String?
        public var startTimeInSeconds: Int?
        public var durationInSeconds: Int?
        public var overallSleepScore: Score?
    }

    public struct HRV: Decodable {
        public var summaryId: String?
        public var calendarDate: String?
        public var startTimeInSeconds: Int?
        public var lastNightAvg: Double?
    }

    public struct BodyComp: Decodable {
        public var summaryId: String?
        public var measurementTimeInSeconds: Int?
        public var weightInGrams: Double?
        public var bodyFatInPercent: Double?
    }

    public struct UserMetrics: Decodable {
        public var summaryId: String?
        public var calendarDate: String?
        public var vo2Max: Double?
    }

    public struct StressDetails: Decodable {
        public var summaryId: String?
        public var calendarDate: String?
        public var startTimeInSeconds: Int?
        /// Zeitversatz (s) → Body-Battery-Wert
        public var timeOffsetBodyBatteryValues: [String: Double]?
    }

    public struct Activity: Decodable {
        public var summaryId: String?
        public var activityName: String?
        public var activityType: String?
        public var startTimeInSeconds: Int?
        public var durationInSeconds: Int?
        public var averageHeartRateInBeatsPerMinute: Double?
        public var activeKilocalories: Double?
    }

    static func date(calendarDate: String?, seconds: Int?) -> Date? {
        if let s = seconds { return Date(timeIntervalSince1970: TimeInterval(s)) }
        guard let cd = calendarDate else { return nil }
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.timeZone = TimeZone.current
        f.dateFormat = "yyyy-MM-dd"
        return f.date(from: cd)
    }

    public static func samples(from payload: Payload) -> [MetricSample] {
        var out: [MetricSample] = []
        func add(_ type: MetricType, _ value: Double?, _ date: Date?, _ id: String?) {
            guard let v = value, let d = date, v.isFinite else { return }
            out.append(MetricSample(type: type, value: v, date: d, source: .garmin, externalID: id.map { "\($0)-\(type.rawValue)" }))
        }
        for d in payload.dailies ?? [] {
            let date = Self.date(calendarDate: d.calendarDate, seconds: d.startTimeInSeconds)
            add(.schritte, d.steps.map(Double.init), date, d.summaryId)
            add(.aktiveKalorien, d.activeKilocalories, date, d.summaryId)
            add(.ruhepuls, d.restingHeartRateInBeatsPerMinute, date, d.summaryId)
            // Garmin meldet -1/-2 für „zu wenig Daten“
            add(.stress, d.averageStressLevel.flatMap { $0 >= 0 ? $0 : nil }, date, d.summaryId)
        }
        for s in payload.sleeps ?? [] {
            // Schlaf wird dem Aufwachtag zugeordnet
            let start = Self.date(calendarDate: s.calendarDate, seconds: s.startTimeInSeconds)
            let end = start.map { $0.addingTimeInterval(TimeInterval(s.durationInSeconds ?? 0)) }
            add(.schlafdauer, s.durationInSeconds.map { Double($0) / 3600 }, end, s.summaryId)
            add(.schlafqualitaet, s.overallSleepScore?.value, end, s.summaryId)
        }
        for h in payload.hrv ?? [] {
            add(.hrv, h.lastNightAvg, Self.date(calendarDate: h.calendarDate, seconds: h.startTimeInSeconds), h.summaryId)
        }
        for b in payload.bodyComps ?? [] {
            let date = b.measurementTimeInSeconds.map { Date(timeIntervalSince1970: TimeInterval($0)) }
            add(.gewicht, b.weightInGrams.map { $0 / 1000 }, date, b.summaryId)
            add(.koerperfett, b.bodyFatInPercent, date, b.summaryId)
        }
        for u in payload.userMetrics ?? [] {
            add(.vo2max, u.vo2Max, Self.date(calendarDate: u.calendarDate, seconds: nil), u.summaryId)
        }
        for st in payload.stressDetails ?? [] {
            guard let start = st.startTimeInSeconds, let values = st.timeOffsetBodyBatteryValues,
                  let lastKey = values.keys.compactMap(Int.init).max(), let v = values[String(lastKey)] else { continue }
            add(.bodyBattery, v, Date(timeIntervalSince1970: TimeInterval(start + lastKey)), st.summaryId)
        }
        return out
    }

    /// Fügt neue Werte hinzu und ersetzt Duplikate (gleiche externe ID).
    public static func merge(_ new: [MetricSample], into existing: [MetricSample]) -> [MetricSample] {
        var result = existing
        var index: [String: Int] = [:]
        for (i, m) in result.enumerated() { if let id = m.externalID { index[id] = i } }
        for m in new {
            if let id = m.externalID, let i = index[id] { result[i] = m }
            else {
                result.append(m)
                if let id = m.externalID { index[id] = result.count - 1 }
            }
        }
        return result
    }
}
