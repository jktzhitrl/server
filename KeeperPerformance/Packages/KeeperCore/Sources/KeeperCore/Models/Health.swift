import Foundation

/// Herkunft eines Messwerts. Messwerte werden NIE erfunden – Demo-Werte sind eindeutig gekennzeichnet.
public enum DataSource: String, Codable, Hashable, CaseIterable, Identifiable {
    case garmin, appleHealth, manuell, berechnet, demo
    public var id: String { rawValue }
    public var label: String {
        switch self {
        case .garmin: "Garmin Connect"
        case .appleHealth: "Apple Health"
        case .manuell: "Manuell"
        case .berechnet: "Berechnet"
        case .demo: "DEMO (Beispieldaten)"
        }
    }
}

public enum MetricType: String, Codable, Hashable, CaseIterable, Identifiable {
    case ruhepuls, hrv, schlafdauer, schlafqualitaet, bodyBattery, stress, schritte, aktiveKalorien,
         trainingsbelastung, erholungszeit, vo2max, gewicht, koerperfett, trainingsbereitschaft, herzfrequenz

    public var id: String { rawValue }

    public var label: String {
        switch self {
        case .ruhepuls: "Ruhepuls"
        case .hrv: "HRV"
        case .schlafdauer: "Schlafdauer"
        case .schlafqualitaet: "Schlafqualität"
        case .bodyBattery: "Body Battery"
        case .stress: "Stresslevel"
        case .schritte: "Schritte"
        case .aktiveKalorien: "Aktive Kalorien"
        case .trainingsbelastung: "Trainingsbelastung"
        case .erholungszeit: "Erholungszeit"
        case .vo2max: "VO2max"
        case .gewicht: "Körpergewicht"
        case .koerperfett: "Körperfett"
        case .trainingsbereitschaft: "Trainingsbereitschaft"
        case .herzfrequenz: "Herzfrequenz"
        }
    }

    public var unit: String {
        switch self {
        case .ruhepuls, .herzfrequenz: "bpm"
        case .hrv: "ms"
        case .schlafdauer: "h"
        case .schlafqualitaet, .bodyBattery, .stress, .trainingsbereitschaft: "/100"
        case .schritte: ""
        case .aktiveKalorien: "kcal"
        case .trainingsbelastung: ""
        case .erholungszeit: "h"
        case .vo2max: "ml/kg/min"
        case .gewicht: "kg"
        case .koerperfett: "%"
        }
    }

    public var symbol: String {
        switch self {
        case .ruhepuls, .herzfrequenz: "heart.fill"
        case .hrv: "waveform.path.ecg"
        case .schlafdauer, .schlafqualitaet: "bed.double.fill"
        case .bodyBattery: "battery.75percent"
        case .stress: "brain.head.profile"
        case .schritte: "figure.walk"
        case .aktiveKalorien: "flame.fill"
        case .trainingsbelastung: "chart.bar.fill"
        case .erholungszeit: "clock.arrow.circlepath"
        case .vo2max: "lungs.fill"
        case .gewicht: "scalemass.fill"
        case .koerperfett: "percent"
        case .trainingsbereitschaft: "gauge.with.dots.needle.67percent"
        }
    }

    /// Welche Quellen diesen Wert grundsätzlich liefern können (laut Dokumentation, siehe docs/GARMIN.md).
    public var possibleSources: [DataSource] {
        switch self {
        case .bodyBattery, .trainingsbereitschaft, .erholungszeit, .trainingsbelastung, .stress:
            [.garmin, .manuell]
        case .hrv, .ruhepuls, .schlafdauer, .schritte, .aktiveKalorien, .vo2max, .gewicht, .koerperfett, .herzfrequenz:
            [.garmin, .appleHealth, .manuell]
        case .schlafqualitaet:
            [.garmin, .manuell]
        }
    }

    public func format(_ value: Double) -> String {
        switch self {
        case .schlafdauer:
            let h = Int(value)
            let m = Int(((value - Double(h)) * 60).rounded())
            return "\(h) h \(m) min"
        case .gewicht, .koerperfett, .vo2max: return String(format: "%.1f", value)
        default: return String(Int(value.rounded()))
        }
    }
}

public struct MetricSample: Codable, Hashable, Identifiable {
    public var id: UUID
    public var type: MetricType
    public var value: Double
    public var date: Date
    public var source: DataSource
    /// Externe ID (z. B. Garmin summaryId / HealthKit UUID) zur Duplikatvermeidung.
    public var externalID: String?

    public init(id: UUID = UUID(), type: MetricType, value: Double, date: Date, source: DataSource,
                externalID: String? = nil) {
        self.id = id
        self.type = type
        self.value = value
        self.date = date
        self.source = source
        self.externalID = externalID
    }
}

public enum ConnectionState: String, Codable, Hashable {
    case nichtVerbunden, verbunden, fehler, nichtVerfuegbar, wartetAufFreigabe
    public var label: String {
        switch self {
        case .nichtVerbunden: "Nicht verbunden"
        case .verbunden: "Verbunden"
        case .fehler: "Fehler"
        case .nichtVerfuegbar: "Auf diesem Gerät nicht verfügbar"
        case .wartetAufFreigabe: "Wartet auf Freigabe durch Garmin"
        }
    }
}

public struct SyncStatus: Codable, Hashable {
    public var source: DataSource
    public var state: ConnectionState
    public var lastSync: Date?
    public var message: String?
    /// Welche Messwerte beim letzten Sync tatsächlich geliefert wurden.
    public var deliveredMetrics: [MetricType]

    public init(source: DataSource, state: ConnectionState = .nichtVerbunden, lastSync: Date? = nil,
                message: String? = nil, deliveredMetrics: [MetricType] = []) {
        self.source = source
        self.state = state
        self.lastSync = lastSync
        self.message = message
        self.deliveredMetrics = deliveredMetrics
    }
}

// MARK: - Täglicher Check-in

public struct PainReport: Codable, Hashable, Identifiable {
    public var id: UUID
    public var area: BodyArea
    /// 0 (kein Schmerz) … 10 (stärkster Schmerz)
    public var intensity: Int
    public var note: String

    public init(id: UUID = UUID(), area: BodyArea, intensity: Int, note: String = "") {
        self.id = id
        self.area = area
        self.intensity = max(0, min(10, intensity))
        self.note = note
    }
}

/// Subjektives Befinden, Skalen 1 (sehr schlecht) … 5 (sehr gut).
/// Bei Muskelkater und Stress gilt: 1 = keiner/kein, 5 = stark.
public struct DailyCheckIn: Codable, Hashable, Identifiable {
    public var id: UUID
    public var date: Date
    public var energy: Int
    public var soreness: Int
    public var sleepQuality: Int
    public var motivation: Int
    public var stress: Int
    public var wellbeing: Int
    public var pains: [PainReport]
    public var note: String
    public var isDemo: Bool

    public init(id: UUID = UUID(), date: Date = Date(), energy: Int = 3, soreness: Int = 2, sleepQuality: Int = 3,
                motivation: Int = 3, stress: Int = 2, wellbeing: Int = 3, pains: [PainReport] = [], note: String = "",
                isDemo: Bool = false) {
        self.id = id
        self.date = date
        self.energy = energy
        self.soreness = soreness
        self.sleepQuality = sleepQuality
        self.motivation = motivation
        self.stress = stress
        self.wellbeing = wellbeing
        self.pains = pains
        self.note = note
        self.isDemo = isDemo
    }

    /// Subjektiver Score 0–100 (höher = besser erholt).
    public var subjectiveScore: Double {
        let positives = Double(energy + sleepQuality + motivation + wellbeing) // 4…20
        let negatives = Double((6 - soreness) + (6 - stress))                  // 2…10
        let raw = (positives + negatives - 6) / 24                              // 0…1
        return max(0, min(100, raw * 100))
    }

    public var maxPain: Int { pains.map(\.intensity).max() ?? 0 }
    public var hasRelevantPain: Bool { maxPain >= 3 }
}

// MARK: - Körper

public struct BodyMeasurement: Codable, Hashable, Identifiable {
    public var id: UUID
    public var date: Date
    public var waistCm: Double?
    public var hipCm: Double?
    public var chestCm: Double?
    public var armCm: Double?
    public var thighCm: Double?
    public var calfCm: Double?
    public var note: String

    public init(id: UUID = UUID(), date: Date = Date(), waistCm: Double? = nil, hipCm: Double? = nil,
                chestCm: Double? = nil, armCm: Double? = nil, thighCm: Double? = nil, calfCm: Double? = nil,
                note: String = "") {
        self.id = id
        self.date = date
        self.waistCm = waistCm
        self.hipCm = hipCm
        self.chestCm = chestCm
        self.armCm = armCm
        self.thighCm = thighCm
        self.calfCm = calfCm
        self.note = note
    }
}

public struct ProgressPhoto: Codable, Hashable, Identifiable {
    public var id: UUID
    public var date: Date
    public var fileName: String
    public var note: String
    public init(id: UUID = UUID(), date: Date = Date(), fileName: String, note: String = "") {
        self.id = id
        self.date = date
        self.fileName = fileName
        self.note = note
    }
}

// MARK: - Ernährung

public enum MealType: String, LabeledEnum {
    case fruehstueck, mittagessen, abendessen, snack, vorTraining, nachTraining
    public var label: String {
        switch self {
        case .fruehstueck: "Frühstück"
        case .mittagessen: "Mittagessen"
        case .abendessen: "Abendessen"
        case .snack: "Snack"
        case .vorTraining: "Vor dem Training"
        case .nachTraining: "Nach dem Training"
        }
    }
}

public struct FoodEntry: Codable, Hashable, Identifiable {
    public var id: UUID
    public var date: Date
    public var meal: MealType
    public var name: String
    public var kcal: Double?
    public var proteinG: Double?
    public var carbsG: Double?
    public var fatG: Double?
    /// Einfacher Modus: Bewertung statt Kalorien (1 = wenig ausgewogen … 3 = sehr ausgewogen)
    public var simpleRating: Int?
    public var hasProteinSource: Bool
    public var hasVegetables: Bool

    public init(id: UUID = UUID(), date: Date = Date(), meal: MealType, name: String, kcal: Double? = nil,
                proteinG: Double? = nil, carbsG: Double? = nil, fatG: Double? = nil, simpleRating: Int? = nil,
                hasProteinSource: Bool = false, hasVegetables: Bool = false) {
        self.id = id
        self.date = date
        self.meal = meal
        self.name = name
        self.kcal = kcal
        self.proteinG = proteinG
        self.carbsG = carbsG
        self.fatG = fatG
        self.simpleRating = simpleRating
        self.hasProteinSource = hasProteinSource
        self.hasVegetables = hasVegetables
    }
}

public struct WaterEntry: Codable, Hashable, Identifiable {
    public var id: UUID
    public var date: Date
    public var milliliters: Int
    public init(id: UUID = UUID(), date: Date = Date(), milliliters: Int) {
        self.id = id
        self.date = date
        self.milliliters = milliliters
    }
}

public struct NutritionGoals: Codable, Hashable {
    public var kcal: Double
    public var proteinG: Double
    public var carbsG: Double
    public var fatG: Double
    public var waterMl: Int

    public init(kcal: Double, proteinG: Double, carbsG: Double, fatG: Double, waterMl: Int) {
        self.kcal = kcal
        self.proteinG = proteinG
        self.carbsG = carbsG
        self.fatG = fatG
        self.waterMl = waterMl
    }
}

public struct PlannedMeal: Codable, Hashable, Identifiable {
    public var id: UUID
    public var weekday: Weekday
    public var meal: MealType
    public var description: String
    public init(id: UUID = UUID(), weekday: Weekday, meal: MealType, description: String) {
        self.id = id
        self.weekday = weekday
        self.meal = meal
        self.description = description
    }
}

// MARK: - Spiele & Leistungstests

public struct GameRecord: Codable, Hashable, Identifiable {
    public var id: UUID
    public var date: Date
    public var opponent: String
    public var homeGame: Bool
    public var minutesPlayed: Int
    public var saves: Int
    public var goalsAgainst: Int
    public var sevenMeterSaves: Int
    public var sevenMeterFaced: Int
    public var rating: Int        // subjektiv 1…10
    public var notes: String
    public var isDemo: Bool

    public init(id: UUID = UUID(), date: Date = Date(), opponent: String = "", homeGame: Bool = true,
                minutesPlayed: Int = 60, saves: Int = 0, goalsAgainst: Int = 0, sevenMeterSaves: Int = 0,
                sevenMeterFaced: Int = 0, rating: Int = 6, notes: String = "", isDemo: Bool = false) {
        self.id = id
        self.date = date
        self.opponent = opponent
        self.homeGame = homeGame
        self.minutesPlayed = minutesPlayed
        self.saves = saves
        self.goalsAgainst = goalsAgainst
        self.sevenMeterSaves = sevenMeterSaves
        self.sevenMeterFaced = sevenMeterFaced
        self.rating = rating
        self.notes = notes
        self.isDemo = isDemo
    }

    public var shotsFaced: Int { saves + goalsAgainst }
    public var savePercentage: Double? {
        shotsFaced > 0 ? Double(saves) / Double(shotsFaced) * 100 : nil
    }
}

public enum PerformanceTestType: String, LabeledEnum {
    case countermovementJump, standweitsprung, seitlicherSprung, reaktionLineal, reaktionApp, shuffle5105,
         seitlicherShuffle4x5, sitAndReach, seitlicheGraetsche, yBalance, unterarmstuetz, einbeinstand

    public var label: String {
        switch self {
        case .countermovementJump: "Counter-Movement-Jump"
        case .standweitsprung: "Standweitsprung"
        case .seitlicherSprung: "Seitlicher Weitsprung (einbeinig)"
        case .reaktionLineal: "Reaktion: Linealtest"
        case .reaktionApp: "Reaktion: App-Test"
        case .shuffle5105: "Pro-Agility 5-10-5"
        case .seitlicherShuffle4x5: "Seitlicher Shuffle 4 × 5 m"
        case .sitAndReach: "Sit-and-Reach"
        case .seitlicheGraetsche: "Seitliche Grätsche (Abstand Boden)"
        case .yBalance: "Y-Balance (Summe, normiert)"
        case .unterarmstuetz: "Unterarmstütz"
        case .einbeinstand: "Einbeinstand mit geschlossenen Augen"
        }
    }

    public var unit: String {
        switch self {
        case .countermovementJump, .standweitsprung, .seitlicherSprung, .reaktionLineal, .sitAndReach,
             .seitlicheGraetsche: "cm"
        case .reaktionApp: "ms"
        case .shuffle5105, .seitlicherShuffle4x5, .unterarmstuetz, .einbeinstand: "s"
        case .yBalance: "%"
        }
    }

    public var higherIsBetter: Bool {
        switch self {
        case .reaktionLineal, .reaktionApp, .shuffle5105, .seitlicherShuffle4x5, .seitlicheGraetsche: false
        default: true
        }
    }

    public var category: String {
        switch self {
        case .countermovementJump, .standweitsprung, .seitlicherSprung: "Sprungkraft"
        case .reaktionLineal, .reaktionApp: "Reaktionsfähigkeit"
        case .shuffle5105, .seitlicherShuffle4x5: "Seitliche Schnelligkeit"
        case .sitAndReach, .seitlicheGraetsche: "Beweglichkeit"
        case .yBalance, .unterarmstuetz, .einbeinstand: "Stabilität"
        }
    }

    public var protocolText: String {
        switch self {
        case .countermovementJump: "Hände in die Hüfte, kurze Ausholbewegung, maximal hoch springen. Messung per Sprungmatte, App oder Wandmarkierung (Reichhöhe minus Standreichhöhe). Bester von 3 Versuchen."
        case .standweitsprung: "Beidbeiniger Absprung hinter einer Linie, Armschwung erlaubt, stabil landen. Gemessen wird bis zur Ferse. Bester von 3 Versuchen."
        case .seitlicherSprung: "Einbeinig seitlich abspringen, auf dem anderen Bein stabil landen (2 s halten). Beide Seiten messen, Mittelwert eintragen."
        case .reaktionLineal: "Partner hält ein Lineal senkrecht, du fängst es nach unangekündigtem Loslassen. Gemessen wird die Fallstrecke in cm (weniger = schneller). Mittelwert aus 5 Versuchen."
        case .reaktionApp: "Reaktionstest in der App: Tippe so schnell wie möglich, sobald das Feld grün wird. Mittelwert aus 5 Versuchen."
        case .shuffle5105: "Start in der Mitte, 5 m nach rechts, 10 m nach links, 5 m zurück zur Mitte. Zeit stoppen, beide Startrichtungen, bester Wert."
        case .seitlicherShuffle4x5: "Seitliche Torwart-Schritte zwischen zwei Hütchen im Abstand von 5 m, 4 Strecken, jeweils Hütchen mit der Hand berühren."
        case .sitAndReach: "Sitzen mit gestreckten Beinen, Füße gegen eine Kiste. Langsam nach vorn schieben. Wert relativ zu den Zehen (+ = über die Zehen hinaus)."
        case .seitlicheGraetsche: "Kontrolliert in die seitliche Grätsche gleiten (Hände stützen). Abstand Schritt–Boden messen. Nur schmerzfrei durchführen!"
        case .yBalance: "Einbeinstand, mit dem freien Fuß in drei Richtungen so weit wie möglich tippen. Summe / (3 × Beinlänge) × 100."
        case .unterarmstuetz: "Unterarmstütz mit gerader Linie Kopf–Ferse so lange wie möglich halten. Abbruch bei Hohlkreuz."
        case .einbeinstand: "Einbeinstand barfuß, Augen geschlossen, Hände in der Hüfte. Zeit bis zum Absetzen, beide Seiten, Mittelwert."
        }
    }
}

public struct PerformanceTestResult: Codable, Hashable, Identifiable {
    public var id: UUID
    public var type: PerformanceTestType
    public var date: Date
    public var value: Double
    public var note: String
    public var isDemo: Bool

    public init(id: UUID = UUID(), type: PerformanceTestType, date: Date = Date(), value: Double, note: String = "",
                isDemo: Bool = false) {
        self.id = id
        self.type = type
        self.date = date
        self.value = value
        self.note = note
        self.isDemo = isDemo
    }
}
