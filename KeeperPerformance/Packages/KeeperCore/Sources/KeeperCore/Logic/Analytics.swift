import Foundation

// MARK: - Gewicht

public struct WeightPoint: Hashable, Identifiable {
    public var id: Date { date }
    public var date: Date
    public var value: Double
    public var avg7: Double?
    public var avg30: Double?
}

public enum WeightStats {
    /// Ein Wert pro Tag (letzte Messung des Tages), mit gleitenden 7- und 30-Tage-Durchschnitten.
    public static func series(_ samples: [MetricSample], calendar: Calendar = .keeper) -> [WeightPoint] {
        let weights = samples.filter { $0.type == .gewicht }
        var perDay: [Date: MetricSample] = [:]
        for s in weights {
            let d = calendar.startOfDay(for: s.date)
            if let e = perDay[d], e.date > s.date { continue }
            perDay[d] = s
        }
        let sorted = perDay.sorted { $0.key < $1.key }
        return sorted.map { day, sample in
            WeightPoint(date: day, value: sample.value,
                        avg7: average(sorted, endingAt: day, days: 7, calendar: calendar),
                        avg30: average(sorted, endingAt: day, days: 30, calendar: calendar))
        }
    }

    static func average(_ list: [(key: Date, value: MetricSample)], endingAt day: Date, days: Int, calendar: Calendar) -> Double? {
        guard let from = calendar.date(byAdding: .day, value: -(days - 1), to: day) else { return nil }
        let values = list.filter { $0.key >= from && $0.key <= day }.map(\.value.value)
        guard values.count >= min(3, days) else { return nil }
        return values.reduce(0, +) / Double(values.count)
    }

    /// Veränderung pro Woche (kg) anhand linearer Regression der letzten `days` Tage.
    public static func weeklyTrend(_ points: [WeightPoint], days: Int = 28, now: Date = Date()) -> Double? {
        let from = now.addingTimeInterval(-Double(days) * 86400)
        let recent = points.filter { $0.date >= from }
        guard recent.count >= 4, let t0 = recent.first?.date else { return nil }
        let xs = recent.map { $0.date.timeIntervalSince(t0) / 86400 }
        let ys = recent.map(\.value)
        let n = Double(xs.count)
        let mx = xs.reduce(0, +) / n, my = ys.reduce(0, +) / n
        let num = zip(xs, ys).reduce(0) { $0 + ($1.0 - mx) * ($1.1 - my) }
        let den = xs.reduce(0) { $0 + ($1 - mx) * ($1 - mx) }
        guard den > 0 else { return nil }
        return num / den * 7
    }

    /// Einordnung des Trends bezogen auf das Ziel (gesund & nachhaltig).
    public static func assessment(trendPerWeek: Double?, goal: WeightGoalType, bodyWeight: Double) -> String {
        guard let t = trendPerWeek else { return "Für eine Trendaussage werden mindestens 4 Messungen in 4 Wochen benötigt." }
        let pct = t / bodyWeight * 100
        switch goal {
        case .halten:
            return abs(pct) < 0.3 ? "Stabil – passt zu deinem Ziel." : "Gewicht verändert sich um \(fmt(t)) kg/Woche. Prüfe, ob das gewollt ist."
        case .aufbauen:
            if pct > 0.5 { return "Zunahme \(fmt(t)) kg/Woche ist recht schnell. Für sauberen Muskelaufbau sind ca. 0,25–0,5 % pro Woche sinnvoll." }
            if pct >= 0.1 { return "Zunahme \(fmt(t)) kg/Woche – ein gesundes Tempo für Muskelaufbau." }
            return "Kaum Zunahme. Falls Muskelaufbau das Ziel ist: etwas mehr essen, vor allem Protein und Kohlenhydrate rund ums Training."
        case .reduzieren:
            if pct < -1 { return "Abnahme \(fmt(t)) kg/Woche ist zu schnell und kann Leistung und Regeneration kosten. Max. ca. 0,5–0,7 % pro Woche." }
            if pct <= -0.2 { return "Abnahme \(fmt(t)) kg/Woche – nachhaltiges Tempo." }
            return "Kaum Veränderung. Kleine Anpassungen genügen; Leistungsfähigkeit hat Vorrang."
        }
    }

    static func fmt(_ v: Double) -> String { String(format: "%+.2f", v) }
}

// MARK: - Trainingsstatistik

public struct WeekStat: Hashable, Identifiable {
    public var id: Date { weekStart }
    public var weekStart: Date
    public var sessions: Int
    public var minutes: Double
    public var volumeKg: Double
    public var load: Double
    public var mobilityMinutes: Double
}

public enum TrainingStats {
    public static func weekly(sessions: [WorkoutSession], mobility: [MobilityCompletion], weeks: Int = 12,
                              now: Date = Date(), calendar: Calendar = .keeper) -> [WeekStat] {
        let thisWeek = calendar.dateInterval(of: .weekOfYear, for: now)?.start ?? now
        return (0..<weeks).reversed().compactMap { back -> WeekStat? in
            guard let start = calendar.date(byAdding: .weekOfYear, value: -back, to: thisWeek),
                  let end = calendar.date(byAdding: .day, value: 7, to: start) else { return nil }
            let s = sessions.filter { $0.status == .abgeschlossen && $0.startedAt >= start && $0.startedAt < end }
            let m = mobility.filter { $0.date >= start && $0.date < end }
            return WeekStat(weekStart: start, sessions: s.count, minutes: s.reduce(0) { $0 + $1.durationMinutes },
                            volumeKg: s.reduce(0) { $0 + $1.totalVolume }, load: s.compactMap(\.load).reduce(0, +),
                            mobilityMinutes: Double(m.reduce(0) { $0 + $1.seconds }) / 60)
        }
    }

    /// Verlauf des geschätzten 1RM einer Übung (bester Satz pro Einheit).
    public static func strengthCurve(exerciseID: String, sessions: [WorkoutSession]) -> [(date: Date, e1rm: Double)] {
        sessions.filter { $0.status == .abgeschlossen }
            .sorted { $0.startedAt < $1.startedAt }
            .compactMap { s in
                s.exercises.filter { $0.exerciseID == exerciseID }.compactMap(\.bestEstimatedOneRepMax).max()
                    .map { (s.startedAt, $0) }
            }
    }

    /// Übungen mit Gewichtsangaben, nach Häufigkeit.
    public static func trackedExercises(sessions: [WorkoutSession]) -> [String] {
        var count: [String: Int] = [:]
        for s in sessions where s.status == .abgeschlossen {
            for e in s.exercises where e.bestEstimatedOneRepMax != nil { count[e.exerciseID, default: 0] += 1 }
        }
        return count.sorted { $0.value > $1.value }.map(\.key)
    }

    /// Tages- und Wochenfortschritt für das Dashboard.
    public static func progress(events: [CalendarEvent], on day: Date, calendar: Calendar = .keeper) -> (todayDone: Int, todayTotal: Int, weekDone: Int, weekTotal: Int) {
        let relevant = events.filter { $0.kind != .termin && $0.kind != .sonstiges && $0.kind != .spiel && $0.kind != .mannschaftstraining }
        let today = relevant.filter { calendar.isDate($0.start, inSameDayAs: day) }
        let week = calendar.dateInterval(of: .weekOfYear, for: day)
        let weekEvents = relevant.filter { week?.contains($0.start) ?? false }
        return (today.filter(\.isCompleted).count, today.count, weekEvents.filter(\.isCompleted).count, weekEvents.count)
    }
}

// MARK: - Filter

public struct WorkoutFilter: Hashable {
    public var search: String = ""
    public var maxMinutes: Int?
    public var intensity: Intensity?
    public var goal: TrainingGoal?
    public var muscle: MuscleGroup?
    public var location: TrainingLocation?
    public var onlyAvailableEquipment: Bool = false
    public var onlyFavorites: Bool = false
    public var type: WorkoutType?

    public init() {}

    public var isActive: Bool {
        !search.isEmpty || maxMinutes != nil || intensity != nil || goal != nil || muscle != nil || location != nil
            || onlyAvailableEquipment || onlyFavorites || type != nil
    }

    public func apply(_ templates: [WorkoutTemplate], exercises: [String: Exercise], profile: AthleteProfile?,
                      favorites: Set<String>) -> [WorkoutTemplate] {
        templates.filter { t in
            if !search.isEmpty {
                let q = search.lowercased()
                let haystack = ([t.name, t.summary, t.type.label] + t.goals.map(\.label)).joined(separator: " ").lowercased()
                if !haystack.contains(q) { return false }
            }
            if let m = maxMinutes, t.estimatedMinutes > m { return false }
            if let i = intensity, t.intensity != i { return false }
            if let g = goal, !t.goals.contains(g) { return false }
            if let type, t.type != type { return false }
            if let l = location, t.location != l && t.location != .ueberall { return false }
            if onlyFavorites && !(favorites.contains(t.id) || t.isFavorite) { return false }
            let exs = t.exerciseIDs.compactMap { exercises[$0] }
            if let mg = muscle, !exs.contains(where: { $0.allMuscles.contains(mg) }) { return false }
            if onlyAvailableEquipment, let p = profile {
                let available = p.availableEquipment(at: t.location == .ueberall ? .zuhause : t.location)
                if !exs.allSatisfy({ $0.isPossible(with: available) }) { return false }
            }
            return true
        }
    }
}

// MARK: - Ernährung

public enum NutritionCalculator {
    /// Orientierungswerte für Sportler (veränderbar). Grundumsatz nach Mifflin-St Jeor (männlich angenommen,
    /// im Profil anpassbar über die Ziele). Keine medizinische Ernährungsberatung.
    public static func suggestedGoals(profile: AthleteProfile, trainingDaysPerWeek: Int) -> NutritionGoals {
        let bmr = 10 * profile.weightKg + 6.25 * profile.heightCm - 5 * Double(profile.age) + 5
        let activity = 1.45 + Double(min(trainingDaysPerWeek, 7)) * 0.05
        var kcal = bmr * activity
        switch profile.weightGoal {
        case .halten: break
        case .aufbauen: kcal += 250
        case .reduzieren: kcal -= 300
        }
        let protein = profile.weightKg * (profile.weightGoal == .reduzieren ? 2.0 : 1.8)
        let fat = profile.weightKg * 1.0
        let carbs = max(0, (kcal - protein * 4 - fat * 9) / 4)
        let water = Int((profile.weightKg * 35).rounded(to: 250))
        return NutritionGoals(kcal: kcal.rounded(to: 50), proteinG: protein.rounded(), carbsG: carbs.rounded(),
                              fatG: fat.rounded(), waterMl: water)
    }

    public static let gameDayGuide: [(String, String)] = [
        ("3–4 h vor dem Spiel", "Kohlenhydratreiche, fettarme Hauptmahlzeit (z. B. Nudeln/Reis mit magerem Protein, wenig Ballaststoffe)."),
        ("60–90 min vorher", "Kleiner Snack: Banane, Reiswaffeln, Toast mit Honig. 300–500 ml Wasser."),
        ("Während des Spiels", "In Pausen trinken; bei langen Turnieren Sportgetränk oder Banane."),
        ("Bis 60 min danach", "Protein + Kohlenhydrate (z. B. Milchprodukt + Obst, Sandwich), Flüssigkeit auffüllen."),
        ("Abends", "Ausgewogene Mahlzeit, ausreichend trinken, Alkohol vermeiden – er verschlechtert die Regeneration.")
    ]

    public static let trainingGuide: [(String, String)] = [
        ("Vor dem Krafttraining (1–2 h)", "Leichte Mahlzeit mit Kohlenhydraten und etwas Protein, z. B. Haferflocken mit Joghurt."),
        ("Nach dem Training", "20–40 g Protein und Kohlenhydrate innerhalb von etwa 2 Stunden."),
        ("Über den Tag", "Protein auf 3–5 Mahlzeiten verteilen, Gemüse und Obst zu jeder Hauptmahlzeit.")
    ]
}

extension Double {
    func rounded(to step: Double) -> Double { (self / step).rounded() * step }
}

// MARK: - Leistungstests

public enum TestStats {
    /// Prozentuale Verbesserung zwischen erstem und letztem Test (Vorzeichen: + = besser).
    public static func improvement(_ results: [PerformanceTestResult]) -> Double? {
        let sorted = results.sorted { $0.date < $1.date }
        guard let first = sorted.first, let last = sorted.last, sorted.count >= 2, first.value != 0 else { return nil }
        let change = (last.value - first.value) / abs(first.value) * 100
        return first.type.higherIsBetter ? change : -change
    }
}

// MARK: - Quellenauswahl

public enum MetricSelector {
    static let priority: [DataSource] = [.garmin, .appleHealth, .manuell, .berechnet, .demo]

    /// Wählt pro Messwert genau eine Quelle (Garmin > Apple Health > manuell), damit Werte unterschiedlicher
    /// Messmethoden nicht vermischt werden – z. B. HRV: Garmin misst RMSSD, Apple Health speichert SDNN.
    /// Gewicht und Körperfett bleiben aus allen Quellen erhalten.
    public static func preferred(_ metrics: [MetricSample], lookbackDays: Int = 30, now: Date = Date()) -> [MetricSample] {
        let from = now.addingTimeInterval(-Double(lookbackDays) * 86400)
        var chosen: [MetricType: DataSource] = [:]
        for type in MetricType.allCases where type != .gewicht && type != .koerperfett {
            let recentSources = Set(metrics.filter { $0.type == type && $0.date >= from }.map(\.source))
            if let best = priority.first(where: { recentSources.contains($0) }) { chosen[type] = best }
        }
        return metrics.filter { m in
            guard let source = chosen[m.type] else { return true }
            return m.source == source
        }
    }
}
