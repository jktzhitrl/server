import Foundation

/// Gemeinsames Protokoll für Auswahllisten in der Oberfläche.
public protocol LabeledEnum: CaseIterable, Hashable, Codable, Identifiable {
    var label: String { get }
}

public extension LabeledEnum where Self: RawRepresentable, RawValue == String {
    var id: String { rawValue }
}

/// Wochentag, Werte kompatibel zu `Calendar.component(.weekday, …)` (1 = Sonntag).
public enum Weekday: Int, CaseIterable, Codable, Hashable, Identifiable, Comparable {
    case montag = 2, dienstag = 3, mittwoch = 4, donnerstag = 5, freitag = 6, samstag = 7, sonntag = 1

    public var id: Int { rawValue }

    public var label: String {
        switch self {
        case .montag: "Montag"
        case .dienstag: "Dienstag"
        case .mittwoch: "Mittwoch"
        case .donnerstag: "Donnerstag"
        case .freitag: "Freitag"
        case .samstag: "Samstag"
        case .sonntag: "Sonntag"
        }
    }

    public var short: String { String(label.prefix(2)) }

    /// Reihenfolge Montag = 0 … Sonntag = 6
    public var mondayIndex: Int { (rawValue + 5) % 7 }

    public static var mondayFirst: [Weekday] { allCases.sorted() }

    public static func < (lhs: Weekday, rhs: Weekday) -> Bool { lhs.mondayIndex < rhs.mondayIndex }

    public static func of(_ date: Date, calendar: Calendar = .keeper) -> Weekday {
        Weekday(rawValue: calendar.component(.weekday, from: date)) ?? .montag
    }
}

public extension Calendar {
    /// Gregorianischer Kalender, Woche beginnt Montag, deutsche Locale.
    static var keeper: Calendar {
        var cal = Calendar(identifier: .gregorian)
        cal.firstWeekday = 2
        cal.minimumDaysInFirstWeek = 4
        cal.locale = Locale(identifier: "de_DE")
        return cal
    }
}

public enum SeasonPhase: String, LabeledEnum {
    case saisonvorbereitung, wettkampfphase, saisonpause, uebergang

    public var label: String {
        switch self {
        case .saisonvorbereitung: "Saisonvorbereitung"
        case .wettkampfphase: "Wettkampfphase (Saison)"
        case .saisonpause: "Saisonpause"
        case .uebergang: "Übergang / Regeneration"
        }
    }

    public var explanation: String {
        switch self {
        case .saisonvorbereitung: "Aufbau von Kraft, Explosivität und Ausdauer. Höheres Trainingsvolumen, 3 Krafteinheiten pro Woche."
        case .wettkampfphase: "Leistung erhalten, frisch in die Spiele gehen. 2 kurze, intensive Krafteinheiten, viel Mobility und Regeneration."
        case .saisonpause: "Gezielte Entwicklung von Schwächen, Grundlagenkraft und Beweglichkeit. Flexibel 2–3 Krafteinheiten."
        case .uebergang: "Aktive Erholung nach der Saison. Wenig Belastung, Beweglichkeit und Spaß an Bewegung."
        }
    }

    /// Geplante Krafteinheiten pro Woche
    public var strengthSessionsPerWeek: Int {
        switch self {
        case .saisonvorbereitung: 3
        case .wettkampfphase: 2
        case .saisonpause: 3
        case .uebergang: 1
        }
    }
}

public enum TrainingLevel: String, LabeledEnum {
    case einsteiger, fortgeschritten, leistungssport
    public var label: String {
        switch self {
        case .einsteiger: "Einsteiger (< 1 Jahr Krafttraining)"
        case .fortgeschritten: "Fortgeschritten (1–3 Jahre)"
        case .leistungssport: "Leistungssportler (> 3 Jahre)"
        }
    }
}

public enum Equipment: String, LabeledEnum {
    case keine, gymnastikmatte, kurzhanteln, langhantel, kettlebell, klimmzugstange, widerstandsband,
         medizinball, plyoBox, huerden, koordinationsleiter, reaktionsball, tennisball, bank, kabelzug,
         beinpresse, faszienrolle, slider, huetchen, wand, handball, sprungseil

    public var label: String {
        switch self {
        case .keine: "Keine Geräte"
        case .gymnastikmatte: "Gymnastikmatte"
        case .kurzhanteln: "Kurzhanteln"
        case .langhantel: "Langhantel & Scheiben"
        case .kettlebell: "Kettlebell"
        case .klimmzugstange: "Klimmzugstange"
        case .widerstandsband: "Widerstandsband / Miniband"
        case .medizinball: "Medizinball"
        case .plyoBox: "Plyo-Box / stabile Erhöhung"
        case .huerden: "Mini-Hürden"
        case .koordinationsleiter: "Koordinationsleiter"
        case .reaktionsball: "Reaktionsball"
        case .tennisball: "Tennisball"
        case .bank: "Hantelbank"
        case .kabelzug: "Kabelzug"
        case .beinpresse: "Beinpresse"
        case .faszienrolle: "Faszienrolle"
        case .slider: "Slider / Handtuch"
        case .huetchen: "Hütchen / Markierungen"
        case .wand: "Wand"
        case .handball: "Handball"
        case .sprungseil: "Springseil"
        }
    }

    /// Geräte, die praktisch immer verfügbar sind.
    public static let alwaysAvailable: Set<Equipment> = [.keine, .wand]

    public static let homeDefault: Set<Equipment> = [.keine, .wand, .gymnastikmatte, .widerstandsband, .tennisball]
    public static let gymDefault: Set<Equipment> = [.kurzhanteln, .langhantel, .kettlebell, .klimmzugstange, .bank,
                                                     .kabelzug, .beinpresse, .medizinball, .plyoBox, .faszienrolle]
    public static let hallDefault: Set<Equipment> = [.huetchen, .huerden, .koordinationsleiter, .handball, .medizinball,
                                                      .reaktionsball, .plyoBox]
}

public enum MuscleGroup: String, LabeledEnum {
    case quadrizeps, hamstrings, gesaess, adduktoren, abduktoren, waden, hueftbeuger, rumpf, schraegeBauchmuskeln,
         unterer_ruecken, oberer_ruecken, latissimus, brust, schulter, rotatorenmanschette, trizeps, bizeps,
         unterarme, ganzkoerper, sprunggelenk, brustwirbelsaeule

    public var label: String {
        switch self {
        case .quadrizeps: "Oberschenkel vorne"
        case .hamstrings: "Beinrückseite"
        case .gesaess: "Gesäß"
        case .adduktoren: "Adduktoren / Leiste"
        case .abduktoren: "Abduktoren"
        case .waden: "Waden"
        case .hueftbeuger: "Hüftbeuger"
        case .rumpf: "Rumpf"
        case .schraegeBauchmuskeln: "Schräge Bauchmuskeln"
        case .unterer_ruecken: "Unterer Rücken"
        case .oberer_ruecken: "Oberer Rücken"
        case .latissimus: "Latissimus"
        case .brust: "Brust"
        case .schulter: "Schulter"
        case .rotatorenmanschette: "Rotatorenmanschette"
        case .trizeps: "Trizeps"
        case .bizeps: "Bizeps"
        case .unterarme: "Unterarme / Griff"
        case .ganzkoerper: "Ganzkörper"
        case .sprunggelenk: "Sprunggelenk / Fuß"
        case .brustwirbelsaeule: "Brustwirbelsäule"
        }
    }
}

/// Trainingsziele bzw. Fähigkeiten, speziell für Handballtorhüter.
public enum TrainingGoal: String, LabeledEnum {
    case explosivkraft, schnellkraft, maximalkraft, kraftausdauer, reaktion, seitlicheBeinarbeit, richtungswechsel,
         koordination, sprungkraft, gleichgewicht, hueftbeweglichkeit, beinbeweglichkeit, rumpfstabilitaet,
         schulterstabilitaet, abwehrbewegungen, untereEcken, obereEcken, einsGegenEins, verletzungspraevention,
         ausdauer, regeneration, mobility, muskelaufbau

    public var label: String {
        switch self {
        case .explosivkraft: "Explosivkraft"
        case .schnellkraft: "Schnellkraft"
        case .maximalkraft: "Maximalkraft"
        case .kraftausdauer: "Kraftausdauer"
        case .reaktion: "Reaktionsgeschwindigkeit"
        case .seitlicheBeinarbeit: "Seitliche Beinarbeit"
        case .richtungswechsel: "Richtungswechsel"
        case .koordination: "Koordination"
        case .sprungkraft: "Sprungkraft"
        case .gleichgewicht: "Gleichgewicht"
        case .hueftbeweglichkeit: "Hüftbeweglichkeit"
        case .beinbeweglichkeit: "Beinbeweglichkeit"
        case .rumpfstabilitaet: "Rumpfstabilität"
        case .schulterstabilitaet: "Schulterstabilität"
        case .abwehrbewegungen: "Abwehrbewegungen"
        case .untereEcken: "Untere Torecken"
        case .obereEcken: "Obere Torecken"
        case .einsGegenEins: "Eins-gegen-eins"
        case .verletzungspraevention: "Verletzungsprävention"
        case .ausdauer: "Handballspezifische Ausdauer"
        case .regeneration: "Regeneration"
        case .mobility: "Beweglichkeit"
        case .muskelaufbau: "Muskelaufbau"
        }
    }
}

public enum Intensity: String, LabeledEnum, Comparable {
    case leicht, mittel, hoch
    public var label: String {
        switch self {
        case .leicht: "Leicht"
        case .mittel: "Mittel"
        case .hoch: "Hoch"
        }
    }
    var order: Int { switch self { case .leicht: 0; case .mittel: 1; case .hoch: 2 } }
    public static func < (l: Intensity, r: Intensity) -> Bool { l.order < r.order }
}

public enum TrainingLocation: String, LabeledEnum {
    case zuhause, fitnessstudio, sporthalle, draussen, ueberall
    public var label: String {
        switch self {
        case .zuhause: "Zuhause"
        case .fitnessstudio: "Fitnessstudio"
        case .sporthalle: "Sporthalle"
        case .draussen: "Draußen"
        case .ueberall: "Überall"
        }
    }
}

public enum WorkoutType: String, LabeledEnum {
    case ganzkoerper, oberkoerper, unterkoerper, push, pull, legs, explosiv, plyometrie, torhueterAthletik,
         reaktion, koordination, stabilisation, core, ausdauer, mobility, stretching, aktiveRegeneration,
         warmup, spielAktivierung, cooldown, zuhauseOhneGeraete, eigene

    public var label: String {
        switch self {
        case .ganzkoerper: "Ganzkörper-Kraft"
        case .oberkoerper: "Oberkörper"
        case .unterkoerper: "Unterkörper"
        case .push: "Push"
        case .pull: "Pull"
        case .legs: "Legs"
        case .explosiv: "Explosivkraft"
        case .plyometrie: "Plyometrie"
        case .torhueterAthletik: "Torhüter-Athletik"
        case .reaktion: "Reaktion"
        case .koordination: "Koordination"
        case .stabilisation: "Stabilisation"
        case .core: "Core"
        case .ausdauer: "Ausdauer"
        case .mobility: "Mobility"
        case .stretching: "Stretching"
        case .aktiveRegeneration: "Aktive Regeneration"
        case .warmup: "Warm-up"
        case .spielAktivierung: "Aktivierung vor dem Spiel"
        case .cooldown: "Cool-down"
        case .zuhauseOhneGeraete: "Zuhause ohne Geräte"
        case .eigene: "Eigene Einheit"
        }
    }

    /// Zählt diese Einheit als (belastendes) Krafttraining?
    public var isStrength: Bool {
        [.ganzkoerper, .oberkoerper, .unterkoerper, .push, .pull, .legs, .explosiv, .plyometrie, .torhueterAthletik]
            .contains(self)
    }

    public var symbol: String {
        switch self {
        case .ganzkoerper, .unterkoerper, .legs: "figure.strengthtraining.traditional"
        case .oberkoerper, .push, .pull: "dumbbell.fill"
        case .explosiv, .plyometrie: "bolt.fill"
        case .torhueterAthletik: "figure.handball"
        case .reaktion: "eye.fill"
        case .koordination: "figure.step.training"
        case .stabilisation, .core: "figure.core.training"
        case .ausdauer: "heart.fill"
        case .mobility, .stretching: "figure.flexibility"
        case .aktiveRegeneration, .cooldown: "leaf.fill"
        case .warmup, .spielAktivierung: "flame.fill"
        case .zuhauseOhneGeraete: "house.fill"
        case .eigene: "star.fill"
        }
    }
}

public enum MobilityFocus: String, LabeledEnum {
    case huefte, adduktoren, leiste, beinrueckseite, sprunggelenke, brustwirbelsaeule, schulter, ruecken, ganzkoerper
    public var label: String {
        switch self {
        case .huefte: "Hüfte"
        case .adduktoren: "Adduktoren"
        case .leiste: "Leiste"
        case .beinrueckseite: "Beinrückseite"
        case .sprunggelenke: "Sprunggelenke"
        case .brustwirbelsaeule: "Brustwirbelsäule"
        case .schulter: "Schulter"
        case .ruecken: "Rücken"
        case .ganzkoerper: "Ganzkörper"
        }
    }
}

public enum BodyArea: String, LabeledEnum {
    case kopfNacken, schulterLinks, schulterRechts, ellbogenHand, oberer_ruecken, unterer_ruecken, leiste, huefte,
         oberschenkelVorne, oberschenkelHinten, knieLinks, knieRechts, wade, sprunggelenkLinks, sprunggelenkRechts,
         fingerDaumen, sonstiges
    public var label: String {
        switch self {
        case .kopfNacken: "Kopf / Nacken"
        case .schulterLinks: "Schulter links"
        case .schulterRechts: "Schulter rechts"
        case .ellbogenHand: "Ellbogen / Handgelenk"
        case .oberer_ruecken: "Oberer Rücken"
        case .unterer_ruecken: "Unterer Rücken"
        case .leiste: "Leiste / Adduktoren"
        case .huefte: "Hüfte"
        case .oberschenkelVorne: "Oberschenkel vorne"
        case .oberschenkelHinten: "Oberschenkel hinten"
        case .knieLinks: "Knie links"
        case .knieRechts: "Knie rechts"
        case .wade: "Wade / Achillessehne"
        case .sprunggelenkLinks: "Sprunggelenk links"
        case .sprunggelenkRechts: "Sprunggelenk rechts"
        case .fingerDaumen: "Finger / Daumen"
        case .sonstiges: "Sonstiges"
        }
    }
}
