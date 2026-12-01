import Foundation

/// Geführte Mobility-Routinen für 5, 10, 15, 20 und 30 Minuten sowie für bestimmte Anlässe.
public enum MobilityLibrary {

    static func s(_ id: String, _ seconds: Int, side: Bool = false, _ cue: String = "") -> MobilityStep {
        MobilityStep(exerciseID: id, durationSeconds: seconds, perSide: side, cue: cue)
    }

    public static let all: [MobilityRoutine] = [
        MobilityRoutine(id: "mob-5-taeglich", name: "Tägliche 5 Minuten", summary: "Kurzer Rundumschlag für Hüfte, Rücken und Sprunggelenke.",
                        focus: [.ganzkoerper, .huefte], moment: .taeglich,
                        steps: [s("katze-kuh", 40), s("worlds-greatest-stretch", 30, side: true),
                                s("hip-90-90", 60), s("sprunggelenk-mobilisation", 25, side: true)]),

        MobilityRoutine(id: "mob-5-morgen", name: "Morgenroutine (5 min)", summary: "Sanft wach werden – Wirbelsäule und Hüfte.",
                        focus: [.ruecken, .huefte, .brustwirbelsaeule], moment: .morgens,
                        steps: [s("katze-kuh", 45), s("open-book", 30, side: true), s("tiefe-hocke", 45), s("armkreisen", 40)]),

        MobilityRoutine(id: "mob-10-huefte", name: "Hüfte & Leiste (10 min)", summary: "Torhüter-Klassiker für Beinabwehr und Spagat.",
                        focus: [.huefte, .adduktoren, .leiste], moment: .torhueter,
                        steps: [s("hip-90-90", 60, "Aufrecht bleiben, langsam wechseln"), s("adduktoren-rocking", 60),
                                s("cossack-squat", 45, "Fersen am Boden lassen"), s("hueft-cars", 30, side: true),
                                s("hueftbeuger-dehnung", 40, side: true), s("tiefe-hocke", 60)]),

        MobilityRoutine(id: "mob-10-abend", name: "Abendroutine (10 min)", summary: "Herunterfahren und besser schlafen.",
                        focus: [.ruecken, .huefte, .beinrueckseite], moment: .abends,
                        steps: [s("katze-kuh", 45), s("taube", 45, side: true), s("hamstring-dehnung", 45, side: true),
                                s("kindhaltung", 60), s("atmung-rueckenlage", 120, "4 s ein, 6–8 s aus")]),

        MobilityRoutine(id: "mob-10-schulter", name: "Schulter & BWS (10 min)", summary: "Für Armabwehr und hohe Bälle.",
                        focus: [.schulter, .brustwirbelsaeule], moment: .torhueter,
                        steps: [s("armkreisen", 45), s("schulter-dislocates", 45), s("open-book", 40, side: true),
                                s("bws-extension-rolle", 60), s("schulter-querdehnung", 30, side: true), s("katze-kuh", 45)]),

        MobilityRoutine(id: "mob-15-aufwaermen", name: "Dynamisches Aufwärmen (15 min)", summary: "Vor Training oder Krafteinheit. Keine langen statischen Dehnungen.",
                        focus: [.ganzkoerper, .huefte, .sprunggelenke], moment: .vorTraining,
                        steps: [s("skippings", 60), s("inchworm", 60), s("worlds-greatest-stretch", 40, side: true),
                                s("beinpendel", 30, side: true), s("cossack-squat", 60), s("hueft-cars", 30, side: true),
                                s("sprunggelenk-mobilisation", 30, side: true), s("armkreisen", 45), s("schulter-dislocates", 45)]),

        MobilityRoutine(id: "mob-15-beine", name: "Beinrückseite & Sprunggelenke (15 min)", summary: "Für hohe Beinabwehr und sichere Landungen.",
                        focus: [.beinrueckseite, .sprunggelenke], moment: .taeglich,
                        steps: [s("faszienrolle-wade", 45, side: true), s("sprunggelenk-mobilisation", 40, side: true),
                                s("beinpendel", 30, side: true), s("hamstring-dehnung", 60, side: true), s("inchworm", 60),
                                s("tiefe-hocke", 60), s("einbeinstand-instabil", 30, side: true)]),

        MobilityRoutine(id: "mob-20-torhueter", name: "Torhüter-Beweglichkeit (20 min)", summary: "Komplettprogramm für Hüfte, Leiste, Beinrückseite und Schulter.",
                        focus: [.huefte, .adduktoren, .beinrueckseite, .schulter], moment: .torhueter,
                        steps: [s("katze-kuh", 45), s("worlds-greatest-stretch", 40, side: true), s("hip-90-90", 90),
                                s("adduktoren-rocking", 60), s("cossack-squat", 60), s("seitliche-graetsche", 60, "Nur so weit wie schmerzfrei"),
                                s("hamstring-dehnung", 45, side: true), s("hueftbeuger-dehnung", 45, side: true),
                                s("open-book", 30, side: true), s("schulter-dislocates", 45), s("tiefe-hocke", 60)]),

        MobilityRoutine(id: "mob-20-regeneration", name: "Regeneration nach dem Spiel (20 min)", summary: "Lockern, rollen, atmen – am Spieltag abends oder am Folgetag.",
                        focus: [.ganzkoerper, .ruecken], moment: .regeneration,
                        steps: [s("faszienrolle-oberschenkel", 120), s("faszienrolle-wade", 60, side: true), s("katze-kuh", 60),
                                s("taube", 60, side: true), s("hamstring-dehnung", 45, side: true), s("adduktoren-rocking", 60),
                                s("kindhaltung", 60), s("atmung-rueckenlage", 180)]),

        MobilityRoutine(id: "mob-30-komplett", name: "Ganzkörper-Mobility (30 min)", summary: "Ausführliche Einheit für freie Tage oder die Saisonpause.",
                        focus: [.ganzkoerper, .huefte, .schulter, .brustwirbelsaeule, .beinrueckseite, .sprunggelenke], moment: .taeglich,
                        steps: [s("katze-kuh", 60), s("bws-extension-rolle", 60), s("open-book", 45, side: true),
                                s("worlds-greatest-stretch", 45, side: true), s("hip-90-90", 120), s("hueft-cars", 40, side: true),
                                s("adduktoren-rocking", 90), s("cossack-squat", 60), s("seitliche-graetsche", 60),
                                s("hamstring-dehnung", 60, side: true), s("hueftbeuger-dehnung", 60, side: true),
                                s("taube", 60, side: true), s("sprunggelenk-mobilisation", 40, side: true),
                                s("schulter-dislocates", 60), s("schulter-querdehnung", 30, side: true), s("tiefe-hocke", 60),
                                s("atmung-rueckenlage", 120)]),

        MobilityRoutine(id: "mob-5-spieltag", name: "Spieltag-Mobility (5 min)", summary: "Morgens am Spieltag: beweglich, aber nicht müde.",
                        focus: [.huefte, .adduktoren], moment: .torhueter,
                        steps: [s("hueft-cars", 30, side: true), s("beinpendel", 25, side: true), s("cossack-squat", 45), s("armkreisen", 30)])
    ]

    public static let byID: [String: MobilityRoutine] = Dictionary(uniqueKeysWithValues: all.map { ($0.id, $0) })

    /// Routinen, deren Dauer zu einem Zeitfenster (5/10/15/20/30 min) passt.
    public static func routines(forMinutes minutes: Int, in list: [MobilityRoutine] = all) -> [MobilityRoutine] {
        list.filter { abs($0.minutes - minutes) <= max(2, minutes / 5) }
    }
}
