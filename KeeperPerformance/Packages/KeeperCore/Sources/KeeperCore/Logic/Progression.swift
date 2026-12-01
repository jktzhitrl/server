import Foundation

public struct ProgressionSuggestion: Hashable {
    public enum Kind: String, Hashable {
        case steigern, wiederholungenSteigern, halten, reduzieren, ersteEinheit
    }
    public var kind: Kind
    public var weightKg: Double?
    public var targetReps: Int?
    public var reason: String
}

/// Doppelte Progression: erst Wiederholungen bis zum oberen Ende des Bereichs, dann Gewicht erhöhen.
/// Bei Schmerzen/roter Ampel wird niemals gesteigert.
public struct ProgressionEngine {
    public init() {}

    public func suggest(for exercise: Exercise, plannedReps: String, history: [WorkoutSession],
                        blockProgression: Bool, readiness: ReadinessLevel = .unbekannt) -> ProgressionSuggestion {
        guard exercise.measure == .gewichtWiederholungen || exercise.measure == .wiederholungen else {
            return ProgressionSuggestion(kind: .halten, weightKg: nil, targetReps: nil,
                                         reason: "Zeit-/Distanzübung: Qualität vor Dauer, steigere nur, wenn die Ausführung sauber bleibt.")
        }
        let range = RepRange.parse(plannedReps) ?? exercise.repRange ?? 8...12
        guard let last = lastLog(of: exercise.id, in: history), !last.workSets.isEmpty else {
            return ProgressionSuggestion(kind: .ersteEinheit, weightKg: nil, targetReps: range.lowerBound,
                                         reason: "Erste Einheit: Wähle ein Gewicht, mit dem du \(range.upperBound) saubere Wiederholungen mit 2–3 Wdh. Reserve schaffst.")
        }
        let sets = last.workSets
        let weight = sets.compactMap(\.weightKg).max()
        let minReps = sets.compactMap(\.reps).min() ?? 0
        let avgRPE = average(sets.compactMap(\.rpe))
        let minRIR = sets.compactMap(\.rir).min()

        if blockProgression || readiness == .rot {
            let reduced = weight.map { roundTo($0 * 0.9, step: exercise.weightIncrementKg) }
            return ProgressionSuggestion(kind: blockProgression ? .halten : .reduzieren,
                                         weightKg: blockProgression ? weight : reduced, targetReps: range.lowerBound,
                                         reason: blockProgression
                                            ? "Keine Steigerung wegen angegebener Beschwerden oder starkem Muskelkater. Gewicht halten oder reduzieren und schmerzfrei bleiben."
                                            : "Geringe Erholung heute: ca. 10 % weniger Gewicht, Technik und Tempo im Fokus.")
        }

        let tooHard = (avgRPE ?? 0) >= 9.5 || (minRIR ?? 3) == 0 && minReps < range.lowerBound
        if minReps < range.lowerBound || tooHard {
            let reduced = weight.map { roundTo($0 - exercise.weightIncrementKg, step: exercise.weightIncrementKg) }
            return ProgressionSuggestion(kind: .reduzieren, weightKg: reduced, targetReps: range.lowerBound,
                                         reason: "Letztes Mal unter \(range.lowerBound) Wdh. bzw. am Limit. Gewicht leicht reduzieren und sauber in den Zielbereich kommen.")
        }

        let hitTop = minReps >= range.upperBound
        let hadReserve = (avgRPE.map { $0 <= 8.5 } ?? true) && (minRIR.map { $0 >= 1 } ?? true)
        if hitTop && hadReserve {
            if let w = weight, exercise.measure == .gewichtWiederholungen {
                let next = w + exercise.weightIncrementKg
                return ProgressionSuggestion(kind: .steigern, weightKg: next, targetReps: range.lowerBound,
                                             reason: "Alle Sätze mit \(range.upperBound)+ Wdh. und Reserve geschafft → +\(format(exercise.weightIncrementKg)) kg, wieder bei \(range.lowerBound) Wdh. starten.")
            }
            return ProgressionSuggestion(kind: .steigern, weightKg: nil, targetReps: range.upperBound + 2,
                                         reason: "Oberes Ende erreicht. Schwierigere Variante wählen oder Wiederholungen erhöhen.")
        }
        return ProgressionSuggestion(kind: .wiederholungenSteigern, weightKg: weight, targetReps: min(minReps + 1, range.upperBound),
                                     reason: "Gleiches Gewicht, Ziel: \(min(minReps + 1, range.upperBound)) Wdh. pro Satz.")
    }

    public func lastLog(of exerciseID: String, in history: [WorkoutSession]) -> ExerciseLog? {
        history.filter { $0.status == .abgeschlossen }
            .sorted { $0.startedAt > $1.startedAt }
            .lazy.compactMap { $0.exercises.first(where: { $0.exerciseID == exerciseID && !$0.workSets.isEmpty }) }
            .first
    }

    private func average(_ v: [Double]) -> Double? { v.isEmpty ? nil : v.reduce(0, +) / Double(v.count) }
    private func roundTo(_ v: Double, step: Double) -> Double { max(0, (v / step).rounded() * step) }
    private func format(_ v: Double) -> String { v == v.rounded() ? String(Int(v)) : String(format: "%.1f", v) }
}

// MARK: - Persönliche Rekorde

public struct PersonalRecord: Hashable, Identifiable {
    public enum Kind: String, Hashable {
        case schwerstesGewicht, geschaetztes1RM, meisteWiederholungen, groesstesVolumen, laengsteZeit
        public var label: String {
            switch self {
            case .schwerstesGewicht: "Schwerstes Gewicht"
            case .geschaetztes1RM: "Geschätztes 1RM"
            case .meisteWiederholungen: "Meiste Wiederholungen"
            case .groesstesVolumen: "Größtes Satzvolumen"
            case .laengsteZeit: "Längste Zeit"
            }
        }
    }
    public var id: String { "\(exerciseID)-\(kind.rawValue)" }
    public var exerciseID: String
    public var kind: Kind
    public var value: Double
    public var date: Date
    public var detail: String
}

public enum RecordTracker {
    public static func records(from sessions: [WorkoutSession]) -> [PersonalRecord] {
        var best: [String: PersonalRecord] = [:]
        func consider(_ r: PersonalRecord) {
            if let existing = best[r.id], existing.value >= r.value { return }
            best[r.id] = r
        }
        for s in sessions where s.status == .abgeschlossen {
            for log in s.exercises {
                for set in log.workSets {
                    if let w = set.weightKg, w > 0 {
                        consider(.init(exerciseID: log.exerciseID, kind: .schwerstesGewicht, value: w, date: s.startedAt,
                                       detail: "\(fmt(w)) kg × \(set.reps ?? 0)"))
                    }
                    if let e = set.estimatedOneRepMax {
                        consider(.init(exerciseID: log.exerciseID, kind: .geschaetztes1RM, value: e, date: s.startedAt,
                                       detail: "\(fmt(e)) kg (Epley)"))
                    }
                    if (set.weightKg ?? 0) == 0, let r = set.reps {
                        consider(.init(exerciseID: log.exerciseID, kind: .meisteWiederholungen, value: Double(r), date: s.startedAt,
                                       detail: "\(r) Wdh."))
                    }
                    if set.volume > 0 {
                        consider(.init(exerciseID: log.exerciseID, kind: .groesstesVolumen, value: set.volume, date: s.startedAt,
                                       detail: "\(fmt(set.volume)) kg"))
                    }
                    if let d = set.durationSeconds, set.reps == nil {
                        consider(.init(exerciseID: log.exerciseID, kind: .laengsteZeit, value: Double(d), date: s.startedAt,
                                       detail: "\(d) s"))
                    }
                }
            }
        }
        return best.values.sorted { $0.date > $1.date }
    }

    /// Rekorde, die in einer bestimmten Session neu aufgestellt wurden.
    public static func newRecords(in session: WorkoutSession, previous: [WorkoutSession]) -> [PersonalRecord] {
        let before = Dictionary(uniqueKeysWithValues: records(from: previous.filter { $0.id != session.id }).map { ($0.id, $0) })
        return records(from: [session]).filter { r in
            guard r.kind != .groesstesVolumen else { return false }
            guard let old = before[r.id] else { return false }   // erste Ausführung zählt nicht als Rekord
            return r.value > old.value
        }
    }

    static func fmt(_ v: Double) -> String { v == v.rounded() ? String(Int(v)) : String(format: "%.1f", v) }
}

// MARK: - Vergleich mit der Vor-Einheit

public struct ExerciseComparison: Hashable {
    public var exerciseID: String
    public var previousVolume: Double
    public var currentVolume: Double
    public var previousBest1RM: Double?
    public var currentBest1RM: Double?
    public var previousDate: Date?

    public var volumeChangePercent: Double? {
        previousVolume > 0 ? (currentVolume - previousVolume) / previousVolume * 100 : nil
    }
}

public enum SessionComparison {
    public static func compare(_ session: WorkoutSession, with history: [WorkoutSession]) -> [ExerciseComparison] {
        let engine = ProgressionEngine()
        let earlier = history.filter { $0.id != session.id && $0.startedAt < session.startedAt }
        return session.exercises.map { log in
            let prev = engine.lastLog(of: log.exerciseID, in: earlier)
            let prevDate = earlier.filter { s in s.exercises.contains { $0.exerciseID == log.exerciseID } }
                .map(\.startedAt).max()
            return ExerciseComparison(exerciseID: log.exerciseID, previousVolume: prev?.volume ?? 0,
                                      currentVolume: log.volume, previousBest1RM: prev?.bestEstimatedOneRepMax,
                                      currentBest1RM: log.bestEstimatedOneRepMax, previousDate: prevDate)
        }
    }
}
