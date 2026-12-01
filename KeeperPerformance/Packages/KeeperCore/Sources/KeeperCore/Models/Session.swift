import Foundation

public enum SetType: String, Codable, Hashable, CaseIterable, Identifiable {
    case aufwaermen, arbeit, dropsatz
    public var id: String { rawValue }
    public var label: String {
        switch self {
        case .aufwaermen: "Aufwärmsatz"
        case .arbeit: "Arbeitssatz"
        case .dropsatz: "Dropsatz"
        }
    }
    public var short: String {
        switch self {
        case .aufwaermen: "W"
        case .arbeit: ""
        case .dropsatz: "D"
        }
    }
}

/// Ein protokollierter Satz.
public struct SetLog: Codable, Hashable, Identifiable {
    public var id: UUID
    public var type: SetType
    public var reps: Int?
    public var weightKg: Double?
    public var durationSeconds: Int?
    public var distanceMeters: Double?
    public var rpe: Double?
    public var rir: Int?
    public var completed: Bool
    public var completedAt: Date?

    public init(id: UUID = UUID(), type: SetType = .arbeit, reps: Int? = nil, weightKg: Double? = nil,
                durationSeconds: Int? = nil, distanceMeters: Double? = nil, rpe: Double? = nil, rir: Int? = nil,
                completed: Bool = false, completedAt: Date? = nil) {
        self.id = id
        self.type = type
        self.reps = reps
        self.weightKg = weightKg
        self.durationSeconds = durationSeconds
        self.distanceMeters = distanceMeters
        self.rpe = rpe
        self.rir = rir
        self.completed = completed
        self.completedAt = completedAt
    }

    /// Volumen = Gewicht × Wdh. (nur abgeschlossene Arbeitssätze zählen in Statistiken)
    public var volume: Double { (weightKg ?? 0) * Double(reps ?? 0) }

    /// Geschätztes 1RM nach Epley (nur sinnvoll bis ca. 12 Wdh.).
    public var estimatedOneRepMax: Double? {
        guard let w = weightKg, let r = reps, w > 0, r > 0 else { return nil }
        if r == 1 { return w }
        return w * (1 + Double(min(r, 12)) / 30)
    }
}

public struct ExerciseLog: Codable, Hashable, Identifiable {
    public var id: UUID
    public var exerciseID: String
    /// ID des Blocks in der Vorlage (für Supersätze/Zirkel)
    public var blockID: UUID?
    public var substitutedFromID: String?
    public var sets: [SetLog]
    public var notes: String

    public init(id: UUID = UUID(), exerciseID: String, blockID: UUID? = nil, substitutedFromID: String? = nil,
                sets: [SetLog] = [], notes: String = "") {
        self.id = id
        self.exerciseID = exerciseID
        self.blockID = blockID
        self.substitutedFromID = substitutedFromID
        self.sets = sets
        self.notes = notes
    }

    public var workSets: [SetLog] { sets.filter { $0.type != .aufwaermen && $0.completed } }
    public var volume: Double { workSets.reduce(0) { $0 + $1.volume } }
    public var bestEstimatedOneRepMax: Double? { workSets.compactMap(\.estimatedOneRepMax).max() }
}

public enum SessionStatus: String, Codable, Hashable {
    case laufend, pausiert, abgeschlossen, abgebrochen
    public var label: String {
        switch self {
        case .laufend: "Läuft"
        case .pausiert: "Pausiert"
        case .abgeschlossen: "Abgeschlossen"
        case .abgebrochen: "Abgebrochen"
        }
    }
}

/// Eine durchgeführte (oder laufende) Trainingseinheit.
public struct WorkoutSession: Codable, Hashable, Identifiable {
    public var id: UUID
    public var templateID: String?
    public var name: String
    public var type: WorkoutType
    public var startedAt: Date
    public var endedAt: Date?
    public var status: SessionStatus
    public var pausedAt: Date?
    public var pausedSeconds: Double
    public var exercises: [ExerciseLog]
    /// Subjektive Belastung der gesamten Einheit (Borg CR-10)
    public var sessionRPE: Double?
    public var notes: String
    public var calendarEventID: UUID?
    public var isDemo: Bool

    public init(id: UUID = UUID(), templateID: String? = nil, name: String, type: WorkoutType,
                startedAt: Date = Date(), endedAt: Date? = nil, status: SessionStatus = .laufend,
                pausedAt: Date? = nil, pausedSeconds: Double = 0, exercises: [ExerciseLog] = [],
                sessionRPE: Double? = nil, notes: String = "", calendarEventID: UUID? = nil, isDemo: Bool = false) {
        self.id = id
        self.templateID = templateID
        self.name = name
        self.type = type
        self.startedAt = startedAt
        self.endedAt = endedAt
        self.status = status
        self.pausedAt = pausedAt
        self.pausedSeconds = pausedSeconds
        self.exercises = exercises
        self.sessionRPE = sessionRPE
        self.notes = notes
        self.calendarEventID = calendarEventID
        self.isDemo = isDemo
    }

    /// Aktive Trainingsdauer ohne Pausen.
    public func activeSeconds(now: Date = Date()) -> Double {
        let end = endedAt ?? (status == .pausiert ? (pausedAt ?? now) : now)
        return max(0, end.timeIntervalSince(startedAt) - pausedSeconds)
    }

    public var durationMinutes: Double { activeSeconds(now: endedAt ?? Date()) / 60 }

    /// Trainingslast nach Foster (Session-RPE × Minuten).
    public var load: Double? {
        guard let rpe = sessionRPE, status == .abgeschlossen else { return nil }
        return rpe * durationMinutes
    }

    public var totalVolume: Double { exercises.reduce(0) { $0 + $1.volume } }
    public var completedSetCount: Int { exercises.reduce(0) { $0 + $1.workSets.count } }

    public mutating func pause(at date: Date = Date()) {
        guard status == .laufend else { return }
        status = .pausiert
        pausedAt = date
    }

    public mutating func resume(at date: Date = Date()) {
        guard status == .pausiert, let p = pausedAt else { return }
        pausedSeconds += date.timeIntervalSince(p)
        pausedAt = nil
        status = .laufend
    }

    public mutating func finish(at date: Date = Date(), rpe: Double?) {
        if status == .pausiert { resume(at: date) }
        status = .abgeschlossen
        endedAt = date
        sessionRPE = rpe
    }

    public mutating func cancel(at date: Date = Date()) {
        if status == .pausiert { resume(at: date) }
        status = .abgebrochen
        endedAt = date
    }

    /// Erstellt eine neue Session aus einer Vorlage, inklusive leerer Sätze.
    public static func start(from template: WorkoutTemplate, exercises lookup: [String: Exercise],
                             at date: Date = Date(), calendarEventID: UUID? = nil) -> WorkoutSession {
        var logs: [ExerciseLog] = []
        for block in template.blocks {
            for item in block.items {
                let ex = lookup[item.exerciseID]
                let setCount = block.kind == .einzeln ? item.sets : max(block.rounds, 1)
                var sets: [SetLog] = (0..<item.warmupSets).map { _ in SetLog(type: .aufwaermen) }
                let range = RepRange.parse(item.reps)
                for _ in 0..<setCount {
                    sets.append(SetLog(type: .arbeit,
                                       reps: ex?.measure == .zeit ? nil : range?.upperBound,
                                       durationSeconds: item.durationSeconds ?? (ex?.measure == .zeit ? ex?.defaultDurationSeconds : nil),
                                       rpe: nil))
                }
                logs.append(ExerciseLog(exerciseID: item.exerciseID, blockID: block.id, sets: sets))
            }
        }
        return WorkoutSession(templateID: template.id, name: template.name, type: template.type,
                              startedAt: date, exercises: logs, calendarEventID: calendarEventID)
    }
}

// MARK: - Kalender

public enum EventKind: String, LabeledEnum {
    case mannschaftstraining, torhuetertraining, spiel, krafttraining, mobility, regeneration, termin, sonstiges

    public var label: String {
        switch self {
        case .mannschaftstraining: "Mannschaftstraining"
        case .torhuetertraining: "Torhütertraining"
        case .spiel: "Spiel"
        case .krafttraining: "Krafttraining"
        case .mobility: "Mobility"
        case .regeneration: "Regeneration"
        case .termin: "Persönlicher Termin"
        case .sonstiges: "Sonstiges"
        }
    }

    public var symbol: String {
        switch self {
        case .mannschaftstraining: "person.3.fill"
        case .torhuetertraining: "figure.handball"
        case .spiel: "sportscourt.fill"
        case .krafttraining: "dumbbell.fill"
        case .mobility: "figure.flexibility"
        case .regeneration: "leaf.fill"
        case .termin: "calendar"
        case .sonstiges: "circle.fill"
        }
    }

    /// Ist dies eine sportliche Belastung?
    public var isTraining: Bool { self != .termin && self != .sonstiges }
}

public enum EventSource: String, Codable, Hashable {
    case manuell, wiederkehrend, automatisch
    public var label: String {
        switch self {
        case .manuell: "Manuell"
        case .wiederkehrend: "Wiederkehrend"
        case .automatisch: "Automatisch geplant"
        }
    }
}

public struct CalendarEvent: Codable, Hashable, Identifiable {
    public var id: UUID
    public var kind: EventKind
    public var title: String
    public var start: Date
    public var durationMinutes: Int
    public var intensity: Intensity
    public var templateID: String?
    public var mobilityRoutineID: String?
    public var important: Bool
    public var source: EventSource
    /// Begründung, warum die automatische Planung dieses Ereignis angelegt/geändert hat.
    public var autoReason: String?
    /// Vom Nutzer fixiert: die automatische Planung verändert das Ereignis nicht.
    public var locked: Bool
    public var completedSessionID: UUID?
    public var recurringID: UUID?
    public var notes: String

    public init(id: UUID = UUID(), kind: EventKind, title: String, start: Date, durationMinutes: Int,
                intensity: Intensity = .mittel, templateID: String? = nil, mobilityRoutineID: String? = nil,
                important: Bool = false, source: EventSource = .manuell, autoReason: String? = nil,
                locked: Bool = false, completedSessionID: UUID? = nil, recurringID: UUID? = nil, notes: String = "") {
        self.id = id
        self.kind = kind
        self.title = title
        self.start = start
        self.durationMinutes = durationMinutes
        self.intensity = intensity
        self.templateID = templateID
        self.mobilityRoutineID = mobilityRoutineID
        self.important = important
        self.source = source
        self.autoReason = autoReason
        self.locked = locked
        self.completedSessionID = completedSessionID
        self.recurringID = recurringID
        self.notes = notes
    }

    public var end: Date { start.addingTimeInterval(Double(durationMinutes) * 60) }
    public var isCompleted: Bool { completedSessionID != nil }
}

/// Protokoll aller automatischen Planänderungen (nachvollziehbar & rückgängig machbar).
public struct PlanChange: Codable, Hashable, Identifiable {
    public enum Action: String, Codable, Hashable {
        case hinzugefuegt, angepasst, entfernt
        public var label: String {
            switch self {
            case .hinzugefuegt: "Hinzugefügt"
            case .angepasst: "Angepasst"
            case .entfernt: "Entfernt"
            }
        }
    }

    public var id: UUID
    public var date: Date
    public var action: Action
    public var eventID: UUID
    public var summary: String
    public var reason: String
    public var previous: CalendarEvent?

    public init(id: UUID = UUID(), date: Date = Date(), action: Action, eventID: UUID, summary: String,
                reason: String, previous: CalendarEvent? = nil) {
        self.id = id
        self.date = date
        self.action = action
        self.eventID = eventID
        self.summary = summary
        self.reason = reason
        self.previous = previous
    }
}
