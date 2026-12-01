import Foundation
import Security
import KeeperCore
#if canImport(ActivityKit)
import ActivityKit
#endif

/// Sichere Ablage von Schlüsseln/Tokens im iOS-Schlüsselbund (nur auf diesem Gerät, nach erster Entsperrung).
enum KeychainStore {
    private static let service = "de.keeperperformance.secrets"

    static func save(_ value: String, for key: String) {
        delete(key)
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: key,
            kSecValueData as String: Data(value.utf8),
            kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        ]
        SecItemAdd(query as CFDictionary, nil)
    }

    static func read(_ key: String) -> String? {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: key,
            kSecReturnData as String: true,
            kSecMatchLimit as String: kSecMatchLimitOne
        ]
        var result: AnyObject?
        guard SecItemCopyMatching(query as CFDictionary, &result) == errSecSuccess, let data = result as? Data else { return nil }
        return String(data: data, encoding: .utf8)
    }

    static func delete(_ key: String) {
        let query: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: service,
                                    kSecAttrAccount as String: key]
        SecItemDelete(query as CFDictionary)
    }

    static func deleteAll() {
        let query: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: service]
        SecItemDelete(query as CFDictionary)
    }
}

/// Lokale Ablage für Fortschrittsfotos und eigene Übungsmedien.
enum MediaStore {
    static var directory: URL {
        let base = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("KeeperPerformance/Media", isDirectory: true)
        try? FileManager.default.createDirectory(at: base, withIntermediateDirectories: true)
        return base
    }

    static func save(_ data: Data, ext: String) throws -> String {
        let name = UUID().uuidString + "." + ext
        try data.write(to: directory.appendingPathComponent(name), options: [.atomic, .completeFileProtection])
        return name
    }

    static func url(_ name: String) -> URL { directory.appendingPathComponent(name) }

    static func delete(_ name: String) { try? FileManager.default.removeItem(at: url(name)) }
}

/// Optionaler KI-Coach über die Claude API. Der API-Schlüssel des Nutzers liegt ausschließlich im Schlüsselbund.
/// Es werden nur nach ausdrücklicher Zustimmung Daten gesendet – und nur die kompakte Zusammenfassung aus
/// `CoachContext.summary()` (keine Rohdaten, keine Fotos, kein Name).
struct AICoachClient {
    static let keyName = "anthropic.apiKey"
    static let model = "claude-opus-5-5"

    enum AIError: LocalizedError {
        case noKey, http(Int, String), refused, empty
        var errorDescription: String? {
            switch self {
            case .noKey: "Kein API-Schlüssel hinterlegt (Profil → KI-Coach)."
            case .http(let c, let m): "KI-Anfrage fehlgeschlagen (\(c)): \(m)"
            case .refused: "Die KI hat diese Anfrage abgelehnt. Bitte formuliere sie anders."
            case .empty: "Leere Antwort erhalten."
            }
        }
    }

    static let systemPrompt = """
    Du bist ein erfahrener Athletiktrainer für Handballtorhüter und antwortest auf Deutsch, klar und praxisnah.
    Regeln:
    - Nutze die bereitgestellten Trainings- und Erholungsdaten. Erfinde keine Messwerte; fehlende Werte benennst du als fehlend.
    - Stelle keine medizinischen Diagnosen und leite aus einzelnen Messwerten keine sicheren Aussagen über Verletzungen oder Krankheiten ab.
      Empfiehl bei starken, anhaltenden oder unklaren Beschwerden ärztliche oder physiotherapeutische Abklärung.
    - Bei angegebenen Schmerzen: keine Belastungssteigerung empfehlen.
    - Vermeide hohe Belastungen 1–2 Tage vor Spielen.
    - Antworte kompakt (meist unter 200 Wörtern), mit konkreten Übungen, Sätzen/Wiederholungen oder Dauer, wenn sinnvoll.
    """

    func ask(_ question: String, context: String, history: [CoachMessage]) async throws -> String {
        guard let key = KeychainStore.read(Self.keyName), !key.isEmpty else { throw AIError.noKey }
        var messages: [[String: Any]] = []
        for m in history.suffix(8) {
            messages.append(["role": m.role == .nutzer ? "user" : "assistant", "content": m.text])
        }
        messages.append(["role": "user", "content": "Aktuelle Daten:\n\(context)\n\nFrage: \(question)"])
        let body: [String: Any] = [
            "model": Self.model,
            "max_tokens": 16000,
            "system": Self.systemPrompt,
            "messages": messages,
            "output_config": ["effort": "low"],
            "fallbacks": "default"
        ]
        var request = URLRequest(url: URL(string: "https://api.anthropic.com/v1/messages")!)
        request.httpMethod = "POST"
        request.timeoutInterval = 120
        request.setValue("application/json", forHTTPHeaderField: "content-type")
        request.setValue(key, forHTTPHeaderField: "x-api-key")
        request.setValue("2026-10-21", forHTTPHeaderField: "anthropic-version")
        request.setValue("server-side-fallback-2026-07-01", forHTTPHeaderField: "anthropic-beta")
        request.httpBody = try JSONSerialization.data(withJSONObject: body)

        let (data, response) = try await URLSession.shared.data(for: request)
        let code = (response as? HTTPURLResponse)?.statusCode ?? 0
        let json = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any]
        guard (200..<300).contains(code) else {
            let msg = ((json?["error"] as? [String: Any])?["message"] as? String) ?? "Unbekannter Fehler"
            throw AIError.http(code, msg)
        }
        if (json?["stop_reason"] as? String) == "refusal" { throw AIError.refused }
        let blocks = json?["content"] as? [[String: Any]] ?? []
        let text = blocks.filter { ($0["type"] as? String) == "text" }.compactMap { $0["text"] as? String }.joined(separator: "\n")
        guard !text.isEmpty else { throw AIError.empty }
        return text
    }
}

/// Live Activity für laufende Trainings (Satzinfo und Pausen-Countdown auf dem Sperrbildschirm).
@MainActor
enum LiveActivityManager {
    #if canImport(ActivityKit)
    private static var current: Activity<WorkoutActivityAttributes>?
    #endif

    static func start(workout: String, exercise: String, setInfo: String) {
        #if canImport(ActivityKit)
        guard ActivityAuthorizationInfo().areActivitiesEnabled, current == nil else { return }
        let state = WorkoutActivityAttributes.ContentState(exerciseName: exercise, setInfo: setInfo, restEndsAt: nil, isPaused: false)
        current = try? Activity.request(attributes: WorkoutActivityAttributes(workoutName: workout),
                                        content: .init(state: state, staleDate: nil))
        #endif
    }

    static func update(exercise: String, setInfo: String, restEndsAt: Date?, paused: Bool) {
        #if canImport(ActivityKit)
        guard let activity = current else { return }
        let state = WorkoutActivityAttributes.ContentState(exerciseName: exercise, setInfo: setInfo, restEndsAt: restEndsAt, isPaused: paused)
        Task { await activity.update(.init(state: state, staleDate: nil)) }
        #endif
    }

    static func end() {
        #if canImport(ActivityKit)
        guard let activity = current else { return }
        current = nil
        Task { await activity.end(nil, dismissalPolicy: .immediate) }
        #endif
    }
}
