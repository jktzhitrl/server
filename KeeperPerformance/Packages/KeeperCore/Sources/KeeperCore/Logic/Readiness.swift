import Foundation

/// Ampel für Trainingsbereitschaft.
public enum ReadinessLevel: String, Codable, Hashable {
    case gruen, gelb, rot, unbekannt
    public var label: String {
        switch self {
        case .gruen: "Gut erholt"
        case .gelb: "Eingeschränkt erholt"
        case .rot: "Erholung empfohlen"
        case .unbekannt: "Zu wenige Daten"
        }
    }
}

/// Ein Baustein der Bereitschaftsbewertung – mit nachvollziehbarer Begründung.
public struct ReadinessComponent: Hashable, Identifiable {
    public var id: String { name }
    public var name: String
    /// 0–100, höher = besser
    public var score: Double
    public var weight: Double
    public var detail: String
    public var source: DataSource
}

public struct ReadinessResult: Hashable {
    public var score: Double?
    public var level: ReadinessLevel
    public var components: [ReadinessComponent]
    /// Messwerte, die nicht verfügbar waren (werden nicht geschätzt!)
    public var missing: [String]
    /// Schmerzen/Beschwerden → keine Belastungssteigerung.
    public var blockProgression: Bool
    public var warnings: [String]
    public var recommendation: String
}

/// Kombiniert subjektiven Check-in mit verfügbaren Messwerten.
/// Wichtig: Dies ist eine Trainingsorientierung, keine medizinische Bewertung.
public struct ReadinessEngine {
    public init() {}

    public func evaluate(on day: Date, metrics: [MetricSample], checkIn: DailyCheckIn?,
                         sessions: [WorkoutSession], calendar: Calendar = .keeper) -> ReadinessResult {
        var components: [ReadinessComponent] = []
        var missing: [String] = []
        var warnings: [String] = []

        let dayStart = calendar.startOfDay(for: day)
        func latest(_ type: MetricType, withinHours: Double = 36) -> MetricSample? {
            metrics.filter { $0.type == type && $0.date <= day.addingTimeInterval(3600 * 12)
                && day.timeIntervalSince($0.date) < withinHours * 3600 }
                .max(by: { $0.date < $1.date })
        }
        func baseline(_ type: MetricType, days: Int = 28) -> Double? {
            guard let from = calendar.date(byAdding: .day, value: -days, to: dayStart) else { return nil }
            let values = metrics.filter { $0.type == type && $0.date >= from && $0.date < dayStart }.map(\.value)
            guard values.count >= 5 else { return nil }
            return values.reduce(0, +) / Double(values.count)
        }

        // HRV im Vergleich zur persönlichen Basislinie
        if let hrv = latest(.hrv) {
            if let base = baseline(.hrv) {
                let ratio = hrv.value / base
                let score = clamp(50 + (ratio - 1) * 250)   // ±20 % → 0…100
                components.append(.init(name: "HRV", score: score, weight: 1.5,
                                        detail: "\(Int(hrv.value)) ms vs. Ø \(Int(base)) ms (\(percent(ratio - 1)))",
                                        source: hrv.source))
            } else {
                missing.append("HRV-Basislinie (mind. 5 Tage Daten nötig)")
            }
        } else { missing.append("HRV") }

        // Ruhepuls: höher als normal = schlechter
        if let rhr = latest(.ruhepuls) {
            if let base = baseline(.ruhepuls) {
                let diff = rhr.value - base
                let score = clamp(70 - diff * 8)
                components.append(.init(name: "Ruhepuls", score: score, weight: 1.0,
                                        detail: "\(Int(rhr.value)) bpm vs. Ø \(Int(base)) bpm (\(diff >= 0 ? "+" : "")\(Int(diff.rounded())))",
                                        source: rhr.source))
                if diff >= 7 { warnings.append("Ruhepuls deutlich über deinem Durchschnitt. Achte auf mögliche Erkältungszeichen – im Zweifel ärztlich abklären.") }
            } else { missing.append("Ruhepuls-Basislinie") }
        } else { missing.append("Ruhepuls") }

        // Schlaf
        if let sleep = latest(.schlafdauer) {
            let score = clamp((sleep.value - 5) / 3.5 * 100) // 5 h → 0, 8,5 h → 100
            components.append(.init(name: "Schlafdauer", score: score, weight: 1.2,
                                    detail: MetricType.schlafdauer.format(sleep.value), source: sleep.source))
        } else { missing.append("Schlafdauer") }

        if let q = latest(.schlafqualitaet) {
            components.append(.init(name: "Schlafqualität (Uhr)", score: clamp(q.value), weight: 0.6,
                                    detail: "\(Int(q.value))/100", source: q.source))
        }

        if let bb = latest(.bodyBattery) {
            components.append(.init(name: "Body Battery", score: clamp(bb.value), weight: 1.0,
                                    detail: "\(Int(bb.value))/100", source: bb.source))
        } else { missing.append("Body Battery") }

        if let tr = latest(.trainingsbereitschaft) {
            components.append(.init(name: "Trainingsbereitschaft (Garmin)", score: clamp(tr.value), weight: 1.0,
                                    detail: "\(Int(tr.value))/100", source: tr.source))
        }

        // Belastung (Acute:Chronic Workload Ratio)
        let load = LoadCalculator.summary(sessions: sessions, until: day, calendar: calendar)
        if let acwr = load.acwr {
            let score: Double
            switch acwr {
            case ..<0.8: score = 80
            case 0.8...1.3: score = 75
            case 1.3...1.5: score = 45
            default: score = 20
            }
            components.append(.init(name: "Belastungsverhältnis", score: score, weight: 0.8,
                                    detail: String(format: "Akut/Chronisch %.2f", acwr), source: .berechnet))
            if acwr > 1.5 { warnings.append("Deine Belastung der letzten 7 Tage ist deutlich höher als üblich (Verhältnis \(String(format: "%.1f", acwr))). Plane bewusst Erholung ein.") }
        }

        // Subjektives Befinden
        var blockProgression = false
        if let c = checkIn, calendar.isDate(c.date, inSameDayAs: day) {
            components.append(.init(name: "Befinden (Check-in)", score: c.subjectiveScore, weight: 2.0,
                                    detail: "Energie \(c.energy)/5, Muskelkater \(c.soreness)/5, Stress \(c.stress)/5",
                                    source: .manuell))
            if c.hasRelevantPain {
                blockProgression = true
                let areas = c.pains.filter { $0.intensity >= 3 }.map(\.area.label).joined(separator: ", ")
                warnings.append("Beschwerden angegeben (\(areas)). Keine Belastungssteigerung, betroffene Bereiche schonen.")
            }
            if c.maxPain >= 6 {
                warnings.append("Starke Schmerzen: Bitte nicht trainieren, sondern ärztlich oder physiotherapeutisch abklären lassen.")
            }
            if c.soreness >= 4 { blockProgression = true }
        } else {
            missing.append("Täglicher Check-in")
        }

        guard !components.isEmpty else {
            return ReadinessResult(score: nil, level: .unbekannt, components: [], missing: missing,
                                   blockProgression: blockProgression, warnings: warnings,
                                   recommendation: "Mach den täglichen Check-in oder verbinde Apple Health / Garmin, damit eine Empfehlung möglich ist.")
        }

        let totalWeight = components.reduce(0) { $0 + $1.weight }
        var score = components.reduce(0) { $0 + $1.score * $1.weight } / totalWeight
        if let c = checkIn, c.maxPain >= 6 { score = min(score, 30) }
        else if blockProgression { score = min(score, 60) }

        let level: ReadinessLevel = score >= 67 ? .gruen : (score >= 45 ? .gelb : .rot)
        let recommendation: String
        switch level {
        case .gruen: recommendation = "Du bist gut erholt. Geplantes Training wie vorgesehen durchführen."
        case .gelb: recommendation = "Training möglich, aber Umfang oder Intensität reduzieren (z. B. 1 Satz weniger, RPE max. 7)."
        case .rot: recommendation = "Heute Regeneration: Mobility, lockere Bewegung oder Pause. Kein intensives Training."
        case .unbekannt: recommendation = ""
        }
        // Wenige Datenpunkte → ehrlich kennzeichnen
        if components.count == 1 { warnings.append("Bewertung basiert nur auf einem Wert und ist entsprechend unsicher.") }

        return ReadinessResult(score: score, level: level, components: components, missing: missing,
                               blockProgression: blockProgression, warnings: warnings, recommendation: recommendation)
    }

    private func clamp(_ v: Double) -> Double { max(0, min(100, v)) }
    private func percent(_ v: Double) -> String { String(format: "%+.0f %%", v * 100) }
}

/// Trainingsbelastung nach Session-RPE (Foster): RPE × Minuten.
public enum LoadCalculator {
    public struct Summary: Hashable {
        public var acute7: Double
        public var chronicWeeklyAvg28: Double
        public var acwr: Double?
        public var sessionsLast7: Int
    }

    public static func summary(sessions: [WorkoutSession], until day: Date, calendar: Calendar = .keeper) -> Summary {
        let end = calendar.date(byAdding: .day, value: 1, to: calendar.startOfDay(for: day)) ?? day
        let start7 = end.addingTimeInterval(-7 * 86400)
        let start28 = end.addingTimeInterval(-28 * 86400)
        let done = sessions.filter { $0.status == .abgeschlossen }
        let last7 = done.filter { $0.startedAt >= start7 && $0.startedAt < end }
        let last28 = done.filter { $0.startedAt >= start28 && $0.startedAt < end }
        let acute = last7.compactMap(\.load).reduce(0, +)
        let chronic = last28.compactMap(\.load).reduce(0, +) / 4
        // ACWR erst ab ausreichender Datenbasis (mind. 3 Wochen mit Training)
        let firstSession = done.map(\.startedAt).min()
        let enoughHistory = firstSession.map { end.timeIntervalSince($0) >= 21 * 86400 } ?? false
        let acwr = (chronic > 0 && enoughHistory) ? acute / chronic : nil
        return Summary(acute7: acute, chronicWeeklyAvg28: chronic, acwr: acwr, sessionsLast7: last7.count)
    }
}
