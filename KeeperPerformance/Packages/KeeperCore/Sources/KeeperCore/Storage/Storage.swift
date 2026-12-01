import Foundation

/// Speichert den App-Zustand als JSON-Datei (lokal, offline). Auf iOS liegt die Datei im
/// Application-Support-Ordner mit Dateischutz `completeUntilFirstUserAuthentication`.
public final class JSONFileStore {
    public let url: URL
    private let fileManager = FileManager.default

    public init(url: URL) {
        self.url = url
    }

    public static func defaultURL(appGroup: String? = nil) -> URL {
        let fm = FileManager.default
        var base: URL = fm.urls(for: .applicationSupportDirectory, in: .userDomainMask).first ?? fm.temporaryDirectory
        #if canImport(Darwin)
        if let group = appGroup, let shared = fm.containerURL(forSecurityApplicationGroupIdentifier: group) {
            base = shared
        }
        #endif
        base.appendPathComponent("KeeperPerformance", isDirectory: true)
        try? fm.createDirectory(at: base, withIntermediateDirectories: true)
        return base.appendingPathComponent("keeper-data.json")
    }

    public static func encoder(pretty: Bool = false) -> JSONEncoder {
        let e = JSONEncoder()
        e.dateEncodingStrategy = .iso8601
        e.outputFormatting = pretty ? [.prettyPrinted, .sortedKeys] : [.sortedKeys]
        return e
    }

    public static func decoder() -> JSONDecoder {
        let d = JSONDecoder()
        d.dateDecodingStrategy = .iso8601
        return d
    }

    public func load() throws -> AppData {
        guard fileManager.fileExists(atPath: url.path) else { return AppData() }
        let data = try Data(contentsOf: url)
        return try Self.decoder().decode(AppData.self, from: data)
    }

    public func save(_ appData: AppData) throws {
        let data = try Self.encoder().encode(appData)
        #if os(iOS)
        try data.write(to: url, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
        #else
        try data.write(to: url, options: [.atomic])
        #endif
    }

    /// Löscht alle gespeicherten Daten vollständig (inkl. Medien-Ordner).
    public func deleteAll(mediaDirectory: URL? = nil) throws {
        if fileManager.fileExists(atPath: url.path) { try fileManager.removeItem(at: url) }
        if let media = mediaDirectory, fileManager.fileExists(atPath: media.path) { try fileManager.removeItem(at: media) }
    }
}

// MARK: - Export

public enum DataExporter {
    /// Vollständiger JSON-Export (kann wieder importiert werden).
    public static func json(_ data: AppData) throws -> Data {
        try JSONFileStore.encoder(pretty: true).encode(data)
    }

    public static func importJSON(_ data: Data) throws -> AppData {
        try JSONFileStore.decoder().decode(AppData.self, from: data)
    }

    /// CSV-Dateien je Bereich (Semikolon als Trenner für deutsche Tabellenprogramme).
    public static func csvFiles(_ data: AppData, exercises: [String: Exercise]) -> [String: String] {
        let iso = ISO8601DateFormatter()
        func row(_ values: [String]) -> String { values.map(escape).joined(separator: ";") }
        func num(_ v: Double?) -> String {
            guard let v else { return "" }
            return String(format: "%.2f", v).replacingOccurrences(of: ".", with: ",")
        }
        func int(_ v: Int?) -> String { v.map(String.init) ?? "" }

        var files: [String: String] = [:]

        var sets = [row(["Datum", "Einheit", "Übung", "Satztyp", "Wiederholungen", "Gewicht_kg", "Dauer_s", "RPE", "RIR"])]
        for s in data.sessions where s.status == .abgeschlossen {
            for log in s.exercises {
                for set in log.sets where set.completed {
                    sets.append(row([iso.string(from: s.startedAt), s.name, exercises[log.exerciseID]?.name ?? log.exerciseID,
                                     set.type.label, int(set.reps), num(set.weightKg), int(set.durationSeconds),
                                     num(set.rpe), int(set.rir)]))
                }
            }
        }
        files["saetze.csv"] = sets.joined(separator: "\n")

        var sessions = [row(["Start", "Ende", "Einheit", "Typ", "Dauer_min", "Session_RPE", "Belastung", "Volumen_kg", "Demo"])]
        for s in data.sessions {
            sessions.append(row([iso.string(from: s.startedAt), s.endedAt.map(iso.string) ?? "", s.name, s.type.label,
                                 num(s.durationMinutes), num(s.sessionRPE), num(s.load), num(s.totalVolume), s.isDemo ? "ja" : "nein"]))
        }
        files["einheiten.csv"] = sessions.joined(separator: "\n")

        var metrics = [row(["Datum", "Messwert", "Wert", "Einheit", "Quelle"])]
        for m in data.metrics.sorted(by: { $0.date < $1.date }) {
            metrics.append(row([iso.string(from: m.date), m.type.label, num(m.value), m.type.unit, m.source.label]))
        }
        files["messwerte.csv"] = metrics.joined(separator: "\n")

        var checkins = [row(["Datum", "Energie", "Muskelkater", "Schlafqualität", "Motivation", "Stress", "Wohlbefinden", "Beschwerden", "Notiz"])]
        for c in data.checkIns {
            checkins.append(row([iso.string(from: c.date), String(c.energy), String(c.soreness), String(c.sleepQuality),
                                 String(c.motivation), String(c.stress), String(c.wellbeing),
                                 c.pains.map { "\($0.area.label) \($0.intensity)/10" }.joined(separator: ", "), c.note]))
        }
        files["checkins.csv"] = checkins.joined(separator: "\n")

        var games = [row(["Datum", "Gegner", "Heim", "Minuten", "Paraden", "Gegentore", "Quote_%", "7m_gehalten", "7m_gesamt", "Bewertung", "Notiz"])]
        for g in data.games {
            games.append(row([iso.string(from: g.date), g.opponent, g.homeGame ? "ja" : "nein", String(g.minutesPlayed),
                              String(g.saves), String(g.goalsAgainst), num(g.savePercentage), String(g.sevenMeterSaves),
                              String(g.sevenMeterFaced), String(g.rating), g.notes]))
        }
        files["spiele.csv"] = games.joined(separator: "\n")

        var tests = [row(["Datum", "Test", "Wert", "Einheit", "Notiz"])]
        for t in data.tests {
            tests.append(row([iso.string(from: t.date), t.type.label, num(t.value), t.type.unit, t.note]))
        }
        files["leistungstests.csv"] = tests.joined(separator: "\n")

        var body = [row(["Datum", "Taille_cm", "Hüfte_cm", "Brust_cm", "Arm_cm", "Oberschenkel_cm", "Wade_cm"])]
        for b in data.measurements {
            body.append(row([iso.string(from: b.date), num(b.waistCm), num(b.hipCm), num(b.chestCm), num(b.armCm), num(b.thighCm), num(b.calfCm)]))
        }
        files["koerpermasse.csv"] = body.joined(separator: "\n")

        var food = [row(["Datum", "Mahlzeit", "Name", "kcal", "Protein_g", "KH_g", "Fett_g"])]
        for f in data.foods {
            food.append(row([iso.string(from: f.date), f.meal.label, f.name, num(f.kcal), num(f.proteinG), num(f.carbsG), num(f.fatG)]))
        }
        files["ernaehrung.csv"] = food.joined(separator: "\n")

        return files
    }

    static func escape(_ value: String) -> String {
        if value.contains(";") || value.contains("\"") || value.contains("\n") {
            return "\"" + value.replacingOccurrences(of: "\"", with: "\"\"") + "\""
        }
        return value
    }
}
