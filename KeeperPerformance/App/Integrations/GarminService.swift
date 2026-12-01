import Foundation
import KeeperCore
#if canImport(AuthenticationServices)
import AuthenticationServices
import UIKit
#endif

/// Anbindung an Garmin Connect über den offiziellen Garmin Connect Developer Program (Health API / Training API).
///
/// Architektur (siehe docs/GARMIN.md):
/// Garmin liefert Gesundheitsdaten per Push/Ping an einen Server-Endpunkt des Entwicklers – eine iPhone-App kann
/// diese Daten nicht direkt abrufen. Deshalb nutzt Keeper einen kleinen, selbst betriebenen „Relay“-Dienst
/// (Vorlage im Ordner `relay/`), der
///   1. die OAuth-Anmeldung bei Garmin durchführt (Client-Secret bleibt auf dem Server),
///   2. Garmins Push-Benachrichtigungen empfängt und speichert,
///   3. der App die Zusammenfassungen über eine geschützte Schnittstelle bereitstellt,
///   4. optional Trainings an die Garmin Training API weiterreicht.
/// Ohne freigeschalteten Garmin-Developer-Zugang bleibt diese Integration inaktiv; Apple Health ist die Alternative.
@MainActor
final class GarminService: NSObject {
    struct SyncOutcome {
        var samples: [MetricSample]
        var status: SyncStatus
    }

    static let tokenKey = "garmin.relay.token"
    #if canImport(AuthenticationServices)
    private var authSession: ASWebAuthenticationSession?
    #endif

    var isConnected: Bool { KeychainStore.read(Self.tokenKey) != nil }

    /// Startet die Garmin-Anmeldung über den Relay im System-Browser-Fenster (ASWebAuthenticationSession).
    func connect(relayURL: String) async throws {
        #if canImport(AuthenticationServices)
        guard let base = URL(string: relayURL), base.scheme == "https" else { throw GarminError.invalidRelay }
        let url = base.appendingPathComponent("garmin/connect")
        let callback: URL = try await withCheckedThrowingContinuation { cont in
            let session = ASWebAuthenticationSession(url: url, callbackURLScheme: "keeperperformance") { url, error in
                if let url { cont.resume(returning: url) } else { cont.resume(throwing: error ?? GarminError.cancelled) }
            }
            session.presentationContextProvider = self
            session.prefersEphemeralWebBrowserSession = false
            self.authSession = session   // Referenz halten, sonst bricht die Anmeldung ab
            session.start()
        }
        authSession = nil
        guard let token = URLComponents(url: callback, resolvingAgainstBaseURL: false)?
            .queryItems?.first(where: { $0.name == "token" })?.value else { throw GarminError.noToken }
        KeychainStore.save(token, for: Self.tokenKey)
        #else
        throw GarminError.invalidRelay
        #endif
    }

    func disconnect() { KeychainStore.delete(Self.tokenKey) }

    /// Holt neue Zusammenfassungen vom Relay.
    func sync(relayURL: String, since: Date = Date().addingTimeInterval(-45 * 86400)) async -> SyncOutcome {
        guard !relayURL.isEmpty, let base = URL(string: relayURL) else {
            return SyncOutcome(samples: [], status: SyncStatus(source: .garmin, state: .nichtVerbunden,
                                                               message: "Kein Garmin-Relay konfiguriert. Siehe Profil → Verbindungen."))
        }
        guard let token = KeychainStore.read(Self.tokenKey) else {
            return SyncOutcome(samples: [], status: SyncStatus(source: .garmin, state: .nichtVerbunden,
                                                               message: "Noch nicht mit Garmin verbunden."))
        }
        var comps = URLComponents(url: base.appendingPathComponent("api/summaries"), resolvingAgainstBaseURL: false)
        comps?.queryItems = [URLQueryItem(name: "since", value: String(Int(since.timeIntervalSince1970)))]
        guard let url = comps?.url else {
            return SyncOutcome(samples: [], status: SyncStatus(source: .garmin, state: .fehler, message: "Ungültige Relay-Adresse"))
        }
        var request = URLRequest(url: url)
        request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        request.timeoutInterval = 30
        do {
            let (data, response) = try await URLSession.shared.data(for: request)
            let code = (response as? HTTPURLResponse)?.statusCode ?? 0
            if code == 401 {
                return SyncOutcome(samples: [], status: SyncStatus(source: .garmin, state: .fehler, message: "Anmeldung abgelaufen – bitte neu verbinden."))
            }
            guard (200..<300).contains(code) else {
                return SyncOutcome(samples: [], status: SyncStatus(source: .garmin, state: .fehler, message: "Relay antwortet mit Status \(code)."))
            }
            let payload = try JSONDecoder().decode(GarminMapping.Payload.self, from: data)
            let samples = GarminMapping.samples(from: payload)
            let delivered = Array(Set(samples.map(\.type))).sorted { $0.rawValue < $1.rawValue }
            return SyncOutcome(samples: samples, status: SyncStatus(source: .garmin, state: .verbunden, lastSync: Date(),
                                                                    message: "\(samples.count) Werte empfangen",
                                                                    deliveredMetrics: delivered))
        } catch {
            return SyncOutcome(samples: [], status: SyncStatus(source: .garmin, state: .fehler, message: error.localizedDescription))
        }
    }

    /// Überträgt eine Einheit über den Relay an die Garmin Training API (erscheint danach in Garmin Connect und
    /// nach Synchronisierung auf kompatiblen Uhren). Erfordert die Freigabe der Training API durch Garmin.
    func sendWorkout(_ template: WorkoutTemplate, exercises: [String: Exercise], relayURL: String, scheduledDate: Date?) async throws {
        guard let base = URL(string: relayURL), let token = KeychainStore.read(Self.tokenKey) else { throw GarminError.notConnected }
        var request = URLRequest(url: base.appendingPathComponent("api/workouts"))
        request.httpMethod = "POST"
        request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try JSONEncoder().encode(GarminWorkoutExport.make(template, exercises: exercises, date: scheduledDate))
        let (_, response) = try await URLSession.shared.data(for: request)
        let code = (response as? HTTPURLResponse)?.statusCode ?? 0
        guard (200..<300).contains(code) else { throw GarminError.server(code) }
    }
}

#if canImport(AuthenticationServices)
extension GarminService: ASWebAuthenticationPresentationContextProviding {
    nonisolated func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        MainActor.assumeIsolated {
            UIApplication.shared.connectedScenes.compactMap { ($0 as? UIWindowScene)?.keyWindow }.first ?? ASPresentationAnchor()
        }
    }
}
#endif

enum GarminError: LocalizedError {
    case invalidRelay, cancelled, noToken, notConnected, server(Int)
    var errorDescription: String? {
        switch self {
        case .invalidRelay: "Bitte eine gültige https-Adresse deines Garmin-Relays eintragen."
        case .cancelled: "Anmeldung abgebrochen."
        case .noToken: "Der Relay hat kein Zugriffstoken zurückgegeben."
        case .notConnected: "Nicht mit Garmin verbunden."
        case .server(let c): "Relay-Fehler (Status \(c))."
        }
    }
}

/// Vereinfachtes, app-eigenes Austauschformat. Der Relay übersetzt es in das Workout-Format der Garmin Training API.
struct GarminWorkoutExport: Codable {
    struct Step: Codable {
        var exerciseName: String
        var category: String
        var sets: Int
        var reps: Int?
        var durationSeconds: Int?
        var restSeconds: Int
        var weightKg: Double?
        var notes: String
    }
    var name: String
    var description: String
    var sport: String
    var scheduledDate: String?
    var steps: [Step]

    static func make(_ t: WorkoutTemplate, exercises: [String: Exercise], date: Date?) -> GarminWorkoutExport {
        let f = DateFormatter(); f.dateFormat = "yyyy-MM-dd"; f.locale = Locale(identifier: "en_US_POSIX")
        let steps = t.blocks.flatMap { block in
            block.items.map { item -> Step in
                let ex = exercises[item.exerciseID]
                return Step(exerciseName: ex?.name ?? item.exerciseID, category: ex?.category.rawValue ?? "",
                            sets: block.kind == .einzeln ? item.sets : block.rounds,
                            reps: RepRange.parse(item.reps)?.upperBound, durationSeconds: item.durationSeconds,
                            restSeconds: block.kind == .einzeln ? item.restSeconds : block.restAfterRoundSeconds,
                            weightKg: nil, notes: item.notes)
            }
        }
        return GarminWorkoutExport(name: t.name, description: t.summary,
                                   sport: t.type.isStrength ? "STRENGTH_TRAINING" : "CARDIO_TRAINING",
                                   scheduledDate: date.map(f.string), steps: steps)
    }
}
