import Foundation

/// Uhrzeit ohne Datum (Stunde/Minute).
public struct TimeOfDay: Codable, Hashable, Comparable {
    public var hour: Int
    public var minute: Int
    public init(hour: Int, minute: Int = 0) {
        self.hour = max(0, min(23, hour))
        self.minute = max(0, min(59, minute))
    }
    public var formatted: String { String(format: "%02d:%02d", hour, minute) }
    public static func < (l: TimeOfDay, r: TimeOfDay) -> Bool { (l.hour, l.minute) < (r.hour, r.minute) }

    public func on(_ day: Date, calendar: Calendar = .keeper) -> Date {
        calendar.date(bySettingHour: hour, minute: minute, second: 0, of: day) ?? day
    }
}

/// Wiederkehrender Termin (z. B. Mannschaftstraining Di + Do 19:30).
public struct RecurringSession: Codable, Hashable, Identifiable {
    public var id: UUID
    public var kind: EventKind
    public var title: String
    public var weekday: Weekday
    public var start: TimeOfDay
    public var durationMinutes: Int
    public var intensity: Intensity

    public init(id: UUID = UUID(), kind: EventKind, title: String, weekday: Weekday, start: TimeOfDay,
                durationMinutes: Int, intensity: Intensity = .hoch) {
        self.id = id
        self.kind = kind
        self.title = title
        self.weekday = weekday
        self.start = start
        self.durationMinutes = durationMinutes
        self.intensity = intensity
    }
}

public enum NutritionMode: String, LabeledEnum {
    case aus, einfach, detailliert
    public var label: String {
        switch self {
        case .aus: "Aus"
        case .einfach: "Einfach (ohne Kalorienzählen)"
        case .detailliert: "Detailliert (Kalorien & Makros)"
        }
    }
}

public enum WeightGoalType: String, LabeledEnum {
    case halten, aufbauen, reduzieren
    public var label: String {
        switch self {
        case .halten: "Gewicht halten"
        case .aufbauen: "Muskelmasse aufbauen"
        case .reduzieren: "Gewicht langsam reduzieren"
        }
    }
}

/// Das individuelle Sportlerprofil. Alle Werte sind jederzeit änderbar.
public struct AthleteProfile: Codable, Hashable {
    public var name: String
    public var age: Int
    public var heightCm: Double
    public var weightKg: Double
    public var trainingLevel: TrainingLevel
    public var league: String
    public var goals: [TrainingGoal]           // Reihenfolge = Priorität
    public var personalGoalsText: String
    public var recurringSessions: [RecurringSession]
    public var gameDays: Set<Weekday>
    public var defaultGameTime: TimeOfDay
    public var availableMinutesPerSession: Int
    public var maxExtraSessionsPerWeek: Int
    public var equipment: Set<Equipment>
    public var gymAccess: Bool
    public var hallAccess: Bool
    public var mobilityLevel: Int              // 1 (sehr steif) … 5 (sehr beweglich)
    public var limitations: [String]           // freie Angaben zu Einschränkungen
    public var preferredTrainingDays: Set<Weekday>
    public var preferredTrainingTime: TimeOfDay
    public var garminModel: String
    public var seasonPhase: SeasonPhase
    public var weightGoal: WeightGoalType
    public var targetWeightKg: Double?
    public var nutritionMode: NutritionMode

    public init(name: String = "",
                age: Int = 20,
                heightCm: Double = 185,
                weightKg: Double = 85,
                trainingLevel: TrainingLevel = .fortgeschritten,
                league: String = "",
                goals: [TrainingGoal] = [.explosivkraft, .reaktion, .hueftbeweglichkeit, .verletzungspraevention],
                personalGoalsText: String = "",
                recurringSessions: [RecurringSession] = AthleteProfile.defaultTeamSessions,
                gameDays: Set<Weekday> = [.samstag],
                defaultGameTime: TimeOfDay = TimeOfDay(hour: 18),
                availableMinutesPerSession: Int = 60,
                maxExtraSessionsPerWeek: Int = 3,
                equipment: Set<Equipment> = Equipment.homeDefault,
                gymAccess: Bool = true,
                hallAccess: Bool = true,
                mobilityLevel: Int = 3,
                limitations: [String] = [],
                preferredTrainingDays: Set<Weekday> = [.montag, .mittwoch, .freitag],
                preferredTrainingTime: TimeOfDay = TimeOfDay(hour: 17),
                garminModel: String = "",
                seasonPhase: SeasonPhase = .wettkampfphase,
                weightGoal: WeightGoalType = .halten,
                targetWeightKg: Double? = nil,
                nutritionMode: NutritionMode = .einfach) {
        self.name = name
        self.age = age
        self.heightCm = heightCm
        self.weightKg = weightKg
        self.trainingLevel = trainingLevel
        self.league = league
        self.goals = goals
        self.personalGoalsText = personalGoalsText
        self.recurringSessions = recurringSessions
        self.gameDays = gameDays
        self.defaultGameTime = defaultGameTime
        self.availableMinutesPerSession = availableMinutesPerSession
        self.maxExtraSessionsPerWeek = maxExtraSessionsPerWeek
        self.equipment = equipment
        self.gymAccess = gymAccess
        self.hallAccess = hallAccess
        self.mobilityLevel = mobilityLevel
        self.limitations = limitations
        self.preferredTrainingDays = preferredTrainingDays
        self.preferredTrainingTime = preferredTrainingTime
        self.garminModel = garminModel
        self.seasonPhase = seasonPhase
        self.weightGoal = weightGoal
        self.targetWeightKg = targetWeightKg
        self.nutritionMode = nutritionMode
    }

    public static let defaultTeamSessions: [RecurringSession] = [
        RecurringSession(kind: .mannschaftstraining, title: "Mannschaftstraining", weekday: .dienstag,
                         start: TimeOfDay(hour: 19, minute: 30), durationMinutes: 90),
        RecurringSession(kind: .mannschaftstraining, title: "Mannschaftstraining", weekday: .donnerstag,
                         start: TimeOfDay(hour: 19, minute: 30), durationMinutes: 90)
    ]

    /// Alle Geräte, die je nach Trainingsort verfügbar sind.
    public func availableEquipment(at location: TrainingLocation) -> Set<Equipment> {
        var set = equipment.union(Equipment.alwaysAvailable)
        switch location {
        case .fitnessstudio where gymAccess: set.formUnion(Equipment.gymDefault)
        case .sporthalle where hallAccess: set.formUnion(Equipment.hallDefault)
        case .ueberall:
            if gymAccess { set.formUnion(Equipment.gymDefault) }
            if hallAccess { set.formUnion(Equipment.hallDefault) }
        default: break
        }
        return set
    }

    public var bmi: Double { weightKg / pow(heightCm / 100, 2) }
}
