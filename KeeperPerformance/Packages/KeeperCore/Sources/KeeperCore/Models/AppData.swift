import Foundation

public enum AppearanceMode: String, LabeledEnum {
    case system, hell, dunkel
    public var label: String {
        switch self {
        case .system: "System"
        case .hell: "Hell"
        case .dunkel: "Dunkel"
        }
    }
}

public struct AppSettings: Codable, Hashable {
    public var appearance: AppearanceMode
    /// Akzentfarbe als Hex (Standard: dezentes Neongrün)
    public var accentHex: String
    /// Demo-Modus: zeigt ausschließlich gekennzeichnete Beispieldaten.
    public var demoMode: Bool
    /// Ausdrückliche Zustimmung, Trainingsdaten an den KI-Anbieter zu senden.
    public var aiConsent: Bool
    public var aiEnabled: Bool
    public var restTimerSound: Bool
    public var restTimerHaptics: Bool
    public var autoStartRestTimer: Bool
    public var healthKitEnabled: Bool
    public var writeWorkoutsToHealth: Bool
    public var garminRelayURL: String
    public var cloudBackupEnabled: Bool
    public var units: String

    public init(appearance: AppearanceMode = .system, accentHex: String = "#7CFF4F", demoMode: Bool = false,
                aiConsent: Bool = false, aiEnabled: Bool = false, restTimerSound: Bool = true,
                restTimerHaptics: Bool = true, autoStartRestTimer: Bool = true, healthKitEnabled: Bool = false,
                writeWorkoutsToHealth: Bool = false, garminRelayURL: String = "", cloudBackupEnabled: Bool = false,
                units: String = "metrisch") {
        self.appearance = appearance
        self.accentHex = accentHex
        self.demoMode = demoMode
        self.aiConsent = aiConsent
        self.aiEnabled = aiEnabled
        self.restTimerSound = restTimerSound
        self.restTimerHaptics = restTimerHaptics
        self.autoStartRestTimer = autoStartRestTimer
        self.healthKitEnabled = healthKitEnabled
        self.writeWorkoutsToHealth = writeWorkoutsToHealth
        self.garminRelayURL = garminRelayURL
        self.cloudBackupEnabled = cloudBackupEnabled
        self.units = units
    }
}

/// Gesamter persistierter App-Zustand. Wird lokal als JSON gespeichert und kann vollständig exportiert werden.
public struct AppData: Codable, Hashable {
    public static let currentSchemaVersion = 1

    public var schemaVersion: Int
    public var profile: AthleteProfile?
    public var settings: AppSettings
    /// Eigene oder bearbeitete Übungen (überschreiben gleichnamige IDs der Standardbibliothek).
    public var customExercises: [Exercise]
    /// Eigene oder bearbeitete Einheiten (überschreiben gleichnamige IDs der Standardbibliothek).
    public var customTemplates: [WorkoutTemplate]
    public var hiddenTemplateIDs: Set<String>
    public var favoriteTemplateIDs: Set<String>
    public var favoriteExerciseIDs: Set<String>
    public var customRoutines: [MobilityRoutine]
    public var favoriteRoutineIDs: Set<String>
    public var events: [CalendarEvent]
    public var planChanges: [PlanChange]
    public var sessions: [WorkoutSession]
    public var mobilityCompletions: [MobilityCompletion]
    public var checkIns: [DailyCheckIn]
    public var metrics: [MetricSample]
    public var syncStatus: [SyncStatus]
    public var measurements: [BodyMeasurement]
    public var photos: [ProgressPhoto]
    public var foods: [FoodEntry]
    public var water: [WaterEntry]
    public var nutritionGoals: NutritionGoals?
    public var mealPlan: [PlannedMeal]
    public var games: [GameRecord]
    public var tests: [PerformanceTestResult]
    public var coachHistory: [CoachMessage]

    public init(schemaVersion: Int = AppData.currentSchemaVersion, profile: AthleteProfile? = nil,
                settings: AppSettings = AppSettings(), customExercises: [Exercise] = [],
                customTemplates: [WorkoutTemplate] = [], hiddenTemplateIDs: Set<String> = [],
                favoriteTemplateIDs: Set<String> = [], favoriteExerciseIDs: Set<String> = [],
                customRoutines: [MobilityRoutine] = [], favoriteRoutineIDs: Set<String> = [],
                events: [CalendarEvent] = [], planChanges: [PlanChange] = [], sessions: [WorkoutSession] = [],
                mobilityCompletions: [MobilityCompletion] = [], checkIns: [DailyCheckIn] = [],
                metrics: [MetricSample] = [], syncStatus: [SyncStatus] = [], measurements: [BodyMeasurement] = [],
                photos: [ProgressPhoto] = [], foods: [FoodEntry] = [], water: [WaterEntry] = [],
                nutritionGoals: NutritionGoals? = nil, mealPlan: [PlannedMeal] = [], games: [GameRecord] = [],
                tests: [PerformanceTestResult] = [], coachHistory: [CoachMessage] = []) {
        self.schemaVersion = schemaVersion
        self.profile = profile
        self.settings = settings
        self.customExercises = customExercises
        self.customTemplates = customTemplates
        self.hiddenTemplateIDs = hiddenTemplateIDs
        self.favoriteTemplateIDs = favoriteTemplateIDs
        self.favoriteExerciseIDs = favoriteExerciseIDs
        self.customRoutines = customRoutines
        self.favoriteRoutineIDs = favoriteRoutineIDs
        self.events = events
        self.planChanges = planChanges
        self.sessions = sessions
        self.mobilityCompletions = mobilityCompletions
        self.checkIns = checkIns
        self.metrics = metrics
        self.syncStatus = syncStatus
        self.measurements = measurements
        self.photos = photos
        self.foods = foods
        self.water = water
        self.nutritionGoals = nutritionGoals
        self.mealPlan = mealPlan
        self.games = games
        self.tests = tests
        self.coachHistory = coachHistory
    }

    // Tolerantes Dekodieren: fehlende Felder (ältere Versionen) bekommen Standardwerte.
    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        func d<T: Decodable>(_ key: CodingKeys, _ fallback: T) -> T {
            (try? c.decodeIfPresent(T.self, forKey: key)) ?? fallback
        }
        schemaVersion = d(.schemaVersion, AppData.currentSchemaVersion)
        profile = try? c.decodeIfPresent(AthleteProfile.self, forKey: .profile)
        settings = d(.settings, AppSettings())
        customExercises = d(.customExercises, [])
        customTemplates = d(.customTemplates, [])
        hiddenTemplateIDs = d(.hiddenTemplateIDs, [])
        favoriteTemplateIDs = d(.favoriteTemplateIDs, [])
        favoriteExerciseIDs = d(.favoriteExerciseIDs, [])
        customRoutines = d(.customRoutines, [])
        favoriteRoutineIDs = d(.favoriteRoutineIDs, [])
        events = d(.events, [])
        planChanges = d(.planChanges, [])
        sessions = d(.sessions, [])
        mobilityCompletions = d(.mobilityCompletions, [])
        checkIns = d(.checkIns, [])
        metrics = d(.metrics, [])
        syncStatus = d(.syncStatus, [])
        measurements = d(.measurements, [])
        photos = d(.photos, [])
        foods = d(.foods, [])
        water = d(.water, [])
        nutritionGoals = try? c.decodeIfPresent(NutritionGoals.self, forKey: .nutritionGoals)
        mealPlan = d(.mealPlan, [])
        games = d(.games, [])
        tests = d(.tests, [])
        coachHistory = d(.coachHistory, [])
    }
}

public struct MobilityCompletion: Codable, Hashable, Identifiable {
    public var id: UUID
    public var routineID: String
    public var date: Date
    public var seconds: Int
    public var isDemo: Bool
    public init(id: UUID = UUID(), routineID: String, date: Date = Date(), seconds: Int, isDemo: Bool = false) {
        self.id = id
        self.routineID = routineID
        self.date = date
        self.seconds = seconds
        self.isDemo = isDemo
    }
}

public struct CoachMessage: Codable, Hashable, Identifiable {
    public enum Role: String, Codable, Hashable { case nutzer, coach }
    public enum Origin: String, Codable, Hashable {
        case regelbasiert, ki
        public var label: String {
            switch self {
            case .regelbasiert: "Regelbasierte Empfehlung"
            case .ki: "KI-Empfehlung"
            }
        }
    }

    public var id: UUID
    public var date: Date
    public var role: Role
    public var text: String
    public var origin: Origin?

    public init(id: UUID = UUID(), date: Date = Date(), role: Role, text: String, origin: Origin? = nil) {
        self.id = id
        self.date = date
        self.role = role
        self.text = text
        self.origin = origin
    }
}
