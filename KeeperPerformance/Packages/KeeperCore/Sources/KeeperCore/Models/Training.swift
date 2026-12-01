import Foundation

public enum ExerciseCategory: String, LabeledEnum {
    case kraft, explosiv, plyometrie, torhueter, reaktion, koordination, core, stabilisation, mobility, dehnung,
         ausdauer, aufwaermen
    public var label: String {
        switch self {
        case .kraft: "Kraft"
        case .explosiv: "Explosivkraft"
        case .plyometrie: "Plyometrie"
        case .torhueter: "Torhüterspezifisch"
        case .reaktion: "Reaktion"
        case .koordination: "Koordination"
        case .core: "Core"
        case .stabilisation: "Stabilisation"
        case .mobility: "Mobility"
        case .dehnung: "Dehnung"
        case .ausdauer: "Ausdauer"
        case .aufwaermen: "Aufwärmen"
        }
    }
}

/// Wie eine Übung gemessen wird.
public enum ExerciseMeasure: String, Codable, Hashable {
    case gewichtWiederholungen   // Gewicht × Wdh.
    case wiederholungen          // nur Wdh. (Körpergewicht)
    case zeit                    // Sekunden
    case distanz                 // Meter
}

/// Eine Übung der Übungsbibliothek.
public struct Exercise: Codable, Hashable, Identifiable {
    public var id: String
    public var name: String
    public var category: ExerciseCategory
    public var measure: ExerciseMeasure
    public var instructions: [String]
    public var primaryMuscles: [MuscleGroup]
    public var secondaryMuscles: [MuscleGroup]
    public var equipment: [Equipment]
    public var difficulty: Int               // 1 leicht … 3 schwer
    public var recommendedSets: Int
    public var recommendedReps: String       // z. B. "6–8", "30 s", "5 pro Seite"
    public var defaultRestSeconds: Int
    public var defaultDurationSeconds: Int?  // für zeitbasierte Übungen
    public var perSide: Bool
    public var commonMistakes: [String]
    public var safetyNotes: [String]
    public var easierVariantID: String?
    public var harderVariantID: String?
    public var alternativeIDs: [String]
    public var keeperBenefit: String
    public var goals: [TrainingGoal]
    /// SF-Symbol als neutrale Illustration, bis eigenes Medium hinterlegt ist.
    public var symbol: String
    /// Dateiname eines vom Nutzer hinterlegten eigenen Fotos/Videos (lokal gespeichert).
    public var userMediaFile: String?
    public var isCustom: Bool
    /// Hantelgewicht-Schrittweite für Progressionsvorschläge (kg).
    public var weightIncrementKg: Double

    public init(id: String, name: String, category: ExerciseCategory, measure: ExerciseMeasure,
                instructions: [String], primaryMuscles: [MuscleGroup], secondaryMuscles: [MuscleGroup] = [],
                equipment: [Equipment], difficulty: Int, recommendedSets: Int, recommendedReps: String,
                defaultRestSeconds: Int = 90, defaultDurationSeconds: Int? = nil, perSide: Bool = false,
                commonMistakes: [String], safetyNotes: [String], easierVariantID: String? = nil,
                harderVariantID: String? = nil, alternativeIDs: [String] = [], keeperBenefit: String,
                goals: [TrainingGoal], symbol: String = "figure.strengthtraining.functional",
                userMediaFile: String? = nil, isCustom: Bool = false, weightIncrementKg: Double = 2.5) {
        self.id = id
        self.name = name
        self.category = category
        self.measure = measure
        self.instructions = instructions
        self.primaryMuscles = primaryMuscles
        self.secondaryMuscles = secondaryMuscles
        self.equipment = equipment
        self.difficulty = difficulty
        self.recommendedSets = recommendedSets
        self.recommendedReps = recommendedReps
        self.defaultRestSeconds = defaultRestSeconds
        self.defaultDurationSeconds = defaultDurationSeconds
        self.perSide = perSide
        self.commonMistakes = commonMistakes
        self.safetyNotes = safetyNotes
        self.easierVariantID = easierVariantID
        self.harderVariantID = harderVariantID
        self.alternativeIDs = alternativeIDs
        self.keeperBenefit = keeperBenefit
        self.goals = goals
        self.symbol = symbol
        self.userMediaFile = userMediaFile
        self.isCustom = isCustom
        self.weightIncrementKg = weightIncrementKg
    }

    public var allMuscles: [MuscleGroup] { primaryMuscles + secondaryMuscles }

    /// Wiederholungsbereich aus `recommendedReps`, z. B. "6–8" → 6...8.
    public var repRange: ClosedRange<Int>? { RepRange.parse(recommendedReps) }

    public func isPossible(with available: Set<Equipment>) -> Bool {
        equipment.allSatisfy { available.contains($0) || Equipment.alwaysAvailable.contains($0) }
    }
}

public enum RepRange {
    /// Liest "8", "6-8", "6–8", "8–10 pro Seite" → ClosedRange. Zeitangaben ("30 s") liefern nil.
    public static func parse(_ text: String) -> ClosedRange<Int>? {
        let tokens = text.lowercased().split(whereSeparator: { $0 == " " || $0 == "/" })
        let timeUnits: Set<String> = ["s", "sek", "sek.", "sekunden", "min", "min.", "minuten", "m", "meter"]
        for token in tokens {
            let t = String(token)
            if timeUnits.contains(t) { return nil }
            // "30s", "2min", "20m"
            if let first = t.first, first.isNumber,
               t.hasSuffix("s") || t.hasSuffix("min") || t.hasSuffix("m") {
                return nil
            }
        }
        let normalized = text.replacingOccurrences(of: "–", with: "-").replacingOccurrences(of: "—", with: "-")
        var numbers: [Int] = []
        var current = ""
        for ch in normalized {
            if ch.isNumber { current.append(ch) } else {
                if let n = Int(current) { numbers.append(n) }
                current = ""
                if numbers.count == 2 { break }
            }
        }
        if let n = Int(current), numbers.count < 2 { numbers.append(n) }
        guard let first = numbers.first else { return nil }
        let second = numbers.count > 1 ? numbers[1] : first
        return min(first, second)...max(first, second)
    }
}

// MARK: - Trainingseinheiten (Vorlagen)

public enum BlockKind: String, Codable, Hashable, CaseIterable, Identifiable {
    case einzeln, supersatz, zirkel
    public var id: String { rawValue }
    public var label: String {
        switch self {
        case .einzeln: "Einzelübung"
        case .supersatz: "Supersatz"
        case .zirkel: "Zirkel"
        }
    }
}

/// Eine geplante Übung innerhalb einer Einheit.
public struct WorkoutItem: Codable, Hashable, Identifiable {
    public var id: UUID
    public var exerciseID: String
    public var sets: Int
    public var reps: String
    public var durationSeconds: Int?
    public var restSeconds: Int
    public var warmupSets: Int
    public var targetRPE: Double?
    public var notes: String

    public init(id: UUID = UUID(), exerciseID: String, sets: Int, reps: String, durationSeconds: Int? = nil,
                restSeconds: Int = 90, warmupSets: Int = 0, targetRPE: Double? = nil, notes: String = "") {
        self.id = id
        self.exerciseID = exerciseID
        self.sets = sets
        self.reps = reps
        self.durationSeconds = durationSeconds
        self.restSeconds = restSeconds
        self.warmupSets = warmupSets
        self.targetRPE = targetRPE
        self.notes = notes
    }
}

/// Block aus einer oder mehreren Übungen (Einzelübung, Supersatz, Zirkel).
public struct WorkoutBlock: Codable, Hashable, Identifiable {
    public var id: UUID
    public var kind: BlockKind
    public var title: String
    /// Runden bei Supersatz/Zirkel. Bei Einzelübungen werden die Sätze des Items verwendet.
    public var rounds: Int
    public var restAfterRoundSeconds: Int
    public var items: [WorkoutItem]

    public init(id: UUID = UUID(), kind: BlockKind = .einzeln, title: String = "", rounds: Int = 1,
                restAfterRoundSeconds: Int = 90, items: [WorkoutItem]) {
        self.id = id
        self.kind = kind
        self.title = title
        self.rounds = rounds
        self.restAfterRoundSeconds = restAfterRoundSeconds
        self.items = items
    }
}

public struct WorkoutTemplate: Codable, Hashable, Identifiable {
    public var id: String
    public var name: String
    public var type: WorkoutType
    public var summary: String
    public var goals: [TrainingGoal]
    public var estimatedMinutes: Int
    public var intensity: Intensity
    public var location: TrainingLocation
    public var phases: [SeasonPhase]
    public var blocks: [WorkoutBlock]
    public var isFavorite: Bool
    public var isCustom: Bool

    public init(id: String, name: String, type: WorkoutType, summary: String, goals: [TrainingGoal],
                estimatedMinutes: Int, intensity: Intensity, location: TrainingLocation,
                phases: [SeasonPhase] = SeasonPhase.allCases, blocks: [WorkoutBlock], isFavorite: Bool = false,
                isCustom: Bool = false) {
        self.id = id
        self.name = name
        self.type = type
        self.summary = summary
        self.goals = goals
        self.estimatedMinutes = estimatedMinutes
        self.intensity = intensity
        self.location = location
        self.phases = phases
        self.blocks = blocks
        self.isFavorite = isFavorite
        self.isCustom = isCustom
    }

    public var allItems: [WorkoutItem] { blocks.flatMap(\.items) }
    public var exerciseIDs: [String] { allItems.map(\.exerciseID) }

    /// Erstellt eine bearbeitbare Kopie mit neuer ID.
    public func duplicated(name newName: String? = nil) -> WorkoutTemplate {
        var copy = self
        copy.id = "custom-" + UUID().uuidString
        copy.name = newName ?? "\(name) (Kopie)"
        copy.isCustom = true
        copy.isFavorite = false
        copy.blocks = blocks.map { block in
            var b = block
            b.id = UUID()
            b.items = block.items.map { item in
                var i = item
                i.id = UUID()
                return i
            }
            return b
        }
        return copy
    }
}

// MARK: - Mobility

public struct MobilityStep: Codable, Hashable, Identifiable {
    public var id: UUID
    public var exerciseID: String
    public var durationSeconds: Int
    public var perSide: Bool
    public var cue: String

    public init(id: UUID = UUID(), exerciseID: String, durationSeconds: Int, perSide: Bool = false, cue: String = "") {
        self.id = id
        self.exerciseID = exerciseID
        self.durationSeconds = durationSeconds
        self.perSide = perSide
        self.cue = cue
    }

    /// Gesamtdauer inkl. beider Seiten.
    public var totalSeconds: Int { perSide ? durationSeconds * 2 : durationSeconds }
}

public enum RoutineMoment: String, LabeledEnum {
    case taeglich, morgens, abends, vorTraining, nachTraining, regeneration, torhueter
    public var label: String {
        switch self {
        case .taeglich: "Täglich"
        case .morgens: "Morgenroutine"
        case .abends: "Abendroutine"
        case .vorTraining: "Dynamisches Aufwärmen"
        case .nachTraining: "Nach dem Training"
        case .regeneration: "Regeneration"
        case .torhueter: "Torhüterspezifisch"
        }
    }
}

public struct MobilityRoutine: Codable, Hashable, Identifiable {
    public var id: String
    public var name: String
    public var summary: String
    public var focus: [MobilityFocus]
    public var moment: RoutineMoment
    public var steps: [MobilityStep]
    /// Pause zwischen Übungen (Übungswechsel) in Sekunden.
    public var transitionSeconds: Int
    public var isCustom: Bool
    public var isFavorite: Bool

    public init(id: String, name: String, summary: String, focus: [MobilityFocus], moment: RoutineMoment,
                steps: [MobilityStep], transitionSeconds: Int = 5, isCustom: Bool = false, isFavorite: Bool = false) {
        self.id = id
        self.name = name
        self.summary = summary
        self.focus = focus
        self.moment = moment
        self.steps = steps
        self.transitionSeconds = transitionSeconds
        self.isCustom = isCustom
        self.isFavorite = isFavorite
    }

    public var totalSeconds: Int {
        steps.reduce(0) { $0 + $1.totalSeconds } + max(0, steps.count - 1) * transitionSeconds
            + steps.filter(\.perSide).count * transitionSeconds
    }

    public var minutes: Int { Int((Double(totalSeconds) / 60).rounded()) }
}
