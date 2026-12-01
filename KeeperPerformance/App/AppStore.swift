import Foundation
import SwiftUI
import Observation
import KeeperCore
#if canImport(WidgetKit)
import WidgetKit
#endif

/// Zentraler App-Zustand. Hält die Daten, speichert lokal und stellt Aktionen für die Oberfläche bereit.
/// Trainingslogik liegt in KeeperCore, externe Schnittstellen in `Integrations/`.
@Observable
@MainActor
final class AppStore {
    private(set) var data: AppData
    private(set) var catalog: Catalog
    var lastError: String?
    /// Laufende Trainingseinheit (wird auch bei App-Neustart wiederhergestellt).
    var activeSessionID: UUID?

    private let realStore: JSONFileStore
    private let demoStore: JSONFileStore
    let health = HealthKitService()
    let garmin = GarminService()
    let calendar = Calendar.keeper

    init() {
        realStore = JSONFileStore(url: JSONFileStore.defaultURL())
        demoStore = JSONFileStore(url: JSONFileStore.defaultURL().deletingLastPathComponent().appendingPathComponent("keeper-demo.json"))
        var loaded = (try? realStore.load()) ?? AppData()
        if loaded.settings.demoMode {
            loaded = (try? demoStore.load()) ?? DemoData.generate()
            loaded.settings.demoMode = true
        }
        data = loaded
        catalog = Catalog(data: loaded)
        activeSessionID = loaded.sessions.first { $0.status == .laufend || $0.status == .pausiert }?.id
    }

    // MARK: Persistenz

    private var store: JSONFileStore { data.settings.demoMode ? demoStore : realStore }

    func update(_ change: (inout AppData) -> Void) {
        change(&data)
        catalog = Catalog(data: data)
        persist()
    }

    private func persist() {
        do {
            try store.save(data)
            refreshWidgets()
        } catch {
            lastError = "Speichern fehlgeschlagen: \(error.localizedDescription)"
        }
    }

    var profile: AthleteProfile? { data.profile }
    var isDemo: Bool { data.settings.demoMode }

    // MARK: Demo-Modus

    func setDemoMode(_ on: Bool) {
        if on {
            try? realStore.save(data)           // echte Daten sichern
            var demo = DemoData.generate()
            demo.settings.appearance = data.settings.appearance
            demo.settings.accentHex = data.settings.accentHex
            data = demo
        } else {
            var real = (try? realStore.load()) ?? AppData()
            real.settings.demoMode = false
            try? demoStore.deleteAll()
            data = real
        }
        catalog = Catalog(data: data)
        if on { planCurrentAndNextWeek() }
        persist()
        if !on { try? realStore.save(data) }
    }

    // MARK: Profil & Onboarding

    func completeOnboarding(_ profile: AthleteProfile) {
        update { d in
            d.profile = profile
            d.nutritionGoals = NutritionCalculator.suggestedGoals(profile: profile,
                                                                  trainingDaysPerWeek: profile.recurringSessions.count + profile.maxExtraSessionsPerWeek)
            if profile.weightKg > 0 {
                d.metrics.append(MetricSample(type: .gewicht, value: profile.weightKg, date: Date(), source: .manuell))
            }
        }
        planCurrentAndNextWeek()
    }

    func saveProfile(_ profile: AthleteProfile, replan: Bool = true) {
        update { $0.profile = profile }
        if replan { planCurrentAndNextWeek() }
    }

    // MARK: Datenabfragen

    func latest(_ type: MetricType) -> MetricSample? {
        MetricSelector.preferred(data.metrics.filter { $0.type == type }).max { $0.date < $1.date }
    }

    func todaysCheckIn(_ day: Date = Date()) -> DailyCheckIn? {
        data.checkIns.filter { calendar.isDate($0.date, inSameDayAs: day) }.max { $0.date < $1.date }
    }

    func readiness(on day: Date = Date()) -> ReadinessResult {
        ReadinessEngine().evaluate(on: day, metrics: MetricSelector.preferred(data.metrics, now: day), checkIn: todaysCheckIn(day), sessions: data.sessions,
                                   calendar: calendar)
    }

    func events(on day: Date) -> [CalendarEvent] {
        data.events.filter { calendar.isDate($0.start, inSameDayAs: day) }.sorted { $0.start < $1.start }
    }

    func upcomingEvents(days: Int = 7, from now: Date = Date()) -> [CalendarEvent] {
        let end = now.addingTimeInterval(Double(days) * 86400)
        return data.events.filter { $0.end >= now && $0.start <= end }.sorted { $0.start < $1.start }
    }

    var completedSessions: [WorkoutSession] {
        data.sessions.filter { $0.status == .abgeschlossen }.sorted { $0.startedAt > $1.startedAt }
    }

    func coachContext(now: Date = Date()) -> CoachContext? {
        guard let p = data.profile else { return nil }
        return CoachContext(now: now, profile: p, readiness: readiness(on: now), todaysEvents: events(on: now),
                            upcomingEvents: upcomingEvents(days: 7, from: now), recentSessions: Array(completedSessions.prefix(10)),
                            exercises: catalog.exercises, templates: catalog.templates, routines: catalog.sortedRoutines,
                            checkIn: todaysCheckIn(now))
    }

    // MARK: Check-in

    func saveCheckIn(_ checkIn: DailyCheckIn) {
        update { d in
            d.checkIns.removeAll { self.calendar.isDate($0.date, inSameDayAs: checkIn.date) }
            d.checkIns.append(checkIn)
        }
        applyReadinessToToday()
    }

    /// Passt heutige automatische Einheiten an Erholung/Beschwerden an (nachvollziehbar, rückgängig machbar).
    func applyReadinessToToday() {
        let r = readiness()
        let result = PlanGenerator(calendar: calendar).adjustForReadiness(day: Date(), events: data.events, readiness: r)
        guard !result.changes.isEmpty else { return }
        update { d in
            d.events = result.events
            d.planChanges.insert(contentsOf: result.changes, at: 0)
        }
    }

    // MARK: Planung

    func planCurrentAndNextWeek() {
        guard let p = data.profile else { return }
        let gen = PlanGenerator(calendar: calendar)
        var events = data.events
        var changes: [PlanChange] = []
        for offset in 0..<2 {
            guard let week = calendar.date(byAdding: .weekOfYear, value: offset, to: Date()) else { continue }
            events = gen.materializeRecurring(weekStart: week, profile: p, events: events, skipped: skippedRecurrences)
            let r = gen.planWeek(weekStart: week, profile: p, events: events, templates: catalog.templates)
            events = r.events
            changes += r.changes
        }
        update { d in
            d.events = events
            d.planChanges.insert(contentsOf: changes, at: 0)
            if d.planChanges.count > 300 { d.planChanges = Array(d.planChanges.prefix(300)) }
        }
        applyReadinessToToday()
    }

    func planWeek(containing day: Date) {
        guard let p = data.profile else { return }
        let gen = PlanGenerator(calendar: calendar)
        let base = gen.materializeRecurring(weekStart: day, profile: p, events: data.events, skipped: skippedRecurrences)
        let r = gen.planWeek(weekStart: day, profile: p, events: base, templates: catalog.templates)
        update { d in
            d.events = r.events
            d.planChanges.insert(contentsOf: r.changes, at: 0)
        }
    }

    func undo(_ change: PlanChange) {
        let events = PlanGenerator(calendar: calendar).undo(change, in: data.events)
        update { d in
            d.events = events
            d.planChanges.removeAll { $0.id == change.id }
        }
    }

    private static let skippedKey = "skippedRecurrences"
    private var skippedRecurrences: Set<String> {
        Set(UserDefaults.standard.stringArray(forKey: Self.skippedKey) ?? [])
    }

    func saveEvent(_ event: CalendarEvent) {
        update { d in
            if let i = d.events.firstIndex(where: { $0.id == event.id }) {
                var e = event
                // Manuell bearbeitete automatische Einträge werden fixiert
                if d.events[i] != event && e.source == .automatisch { e.locked = true }
                d.events[i] = e
            } else {
                d.events.append(event)
            }
            d.events.sort { $0.start < $1.start }
        }
    }

    func deleteEvent(_ event: CalendarEvent) {
        if let rid = event.recurringID {
            var s = skippedRecurrences
            s.insert(PlanGenerator.recurrenceKey(rid, day: event.start, calendar: calendar))
            UserDefaults.standard.set(Array(s), forKey: Self.skippedKey)
        }
        update { $0.events.removeAll { $0.id == event.id } }
    }

    // MARK: Training

    func startWorkout(_ template: WorkoutTemplate, eventID: UUID? = nil) -> UUID {
        if let running = activeSession { return running.id }
        var session = WorkoutSession.start(from: template, exercises: catalog.exercises, calendarEventID: eventID)
        // Vorschläge aus der Progression als Startwerte eintragen
        let r = readiness()
        let engine = ProgressionEngine()
        for i in session.exercises.indices {
            guard let ex = catalog.exercises[session.exercises[i].exerciseID] else { continue }
            let item = template.allItems.first { $0.exerciseID == ex.id }
            let suggestion = engine.suggest(for: ex, plannedReps: item?.reps ?? ex.recommendedReps, history: data.sessions,
                                            blockProgression: r.blockProgression, readiness: r.level)
            for j in session.exercises[i].sets.indices {
                if session.exercises[i].sets[j].type == .arbeit {
                    if let w = suggestion.weightKg { session.exercises[i].sets[j].weightKg = w }
                    if let reps = suggestion.targetReps, ex.measure != .zeit { session.exercises[i].sets[j].reps = reps }
                } else if let w = suggestion.weightKg {
                    session.exercises[i].sets[j].weightKg = (w * 0.5 / 2.5).rounded() * 2.5
                    session.exercises[i].sets[j].reps = 8
                }
            }
        }
        session.isDemo = isDemo
        update { $0.sessions.append(session) }
        activeSessionID = session.id
        return session.id
    }

    func startEmptyWorkout() -> UUID {
        let t = WorkoutTemplate(id: "frei-\(UUID().uuidString)", name: "Freies Training", type: .eigene, summary: "",
                                goals: [], estimatedMinutes: 45, intensity: .mittel, location: .ueberall, blocks: [])
        return startWorkout(t)
    }

    var activeSession: WorkoutSession? {
        guard let id = activeSessionID else { return nil }
        return data.sessions.first { $0.id == id && ($0.status == .laufend || $0.status == .pausiert) }
    }

    func session(_ id: UUID) -> WorkoutSession? { data.sessions.first { $0.id == id } }

    func updateSession(_ session: WorkoutSession) {
        update { d in
            if let i = d.sessions.firstIndex(where: { $0.id == session.id }) { d.sessions[i] = session }
        }
    }

    /// Schließt eine Einheit ab, markiert den Kalendereintrag und liefert neue Rekorde.
    @discardableResult
    func finishSession(_ session: WorkoutSession, rpe: Double?) -> [PersonalRecord] {
        var s = session
        // nicht erledigte leere Sätze entfernen
        for i in s.exercises.indices { s.exercises[i].sets.removeAll { !$0.completed } }
        s.exercises.removeAll { $0.sets.isEmpty }
        s.finish(rpe: rpe)
        let records = RecordTracker.newRecords(in: s, previous: data.sessions)
        update { d in
            if let i = d.sessions.firstIndex(where: { $0.id == s.id }) { d.sessions[i] = s }
            if let eid = s.calendarEventID, let ei = d.events.firstIndex(where: { $0.id == eid }) {
                d.events[ei].completedSessionID = s.id
            } else if let ei = d.events.firstIndex(where: {
                $0.templateID == s.templateID && self.calendar.isDate($0.start, inSameDayAs: s.startedAt) && !$0.isCompleted
            }) {
                d.events[ei].completedSessionID = s.id
            }
        }
        activeSessionID = nil
        if data.settings.writeWorkoutsToHealth && !isDemo {
            Task { await health.saveWorkout(s) }
        }
        return records
    }

    func cancelSession(_ session: WorkoutSession) {
        update { d in d.sessions.removeAll { $0.id == session.id } }
        activeSessionID = nil
    }

    func completeMobility(_ routine: MobilityRoutine, seconds: Int) {
        update { d in
            d.mobilityCompletions.append(MobilityCompletion(routineID: routine.id, seconds: seconds, isDemo: d.settings.demoMode))
            if let i = d.events.firstIndex(where: {
                $0.mobilityRoutineID == routine.id && self.calendar.isDateInToday($0.start) && !$0.isCompleted
            }) {
                d.events[i].completedSessionID = UUID()
            }
        }
    }

    // MARK: Bibliothek bearbeiten

    func saveTemplate(_ t: WorkoutTemplate) {
        update { d in
            d.customTemplates.removeAll { $0.id == t.id }
            d.customTemplates.append(t)
            d.hiddenTemplateIDs.remove(t.id)
        }
    }

    func deleteTemplate(_ t: WorkoutTemplate) {
        update { d in
            d.customTemplates.removeAll { $0.id == t.id }
            if WorkoutLibrary.byID[t.id] != nil && !t.isCustom { d.hiddenTemplateIDs.insert(t.id) }
        }
    }

    func resetTemplate(_ id: String) {
        update { $0.customTemplates.removeAll { $0.id == id } }
    }

    func toggleFavorite(template id: String) {
        update { d in
            if d.favoriteTemplateIDs.contains(id) { d.favoriteTemplateIDs.remove(id) } else { d.favoriteTemplateIDs.insert(id) }
        }
    }

    func toggleFavorite(exercise id: String) {
        update { d in
            if d.favoriteExerciseIDs.contains(id) { d.favoriteExerciseIDs.remove(id) } else { d.favoriteExerciseIDs.insert(id) }
        }
    }

    func toggleFavorite(routine id: String) {
        update { d in
            if d.favoriteRoutineIDs.contains(id) { d.favoriteRoutineIDs.remove(id) } else { d.favoriteRoutineIDs.insert(id) }
        }
    }

    func saveExercise(_ e: Exercise) {
        update { d in
            d.customExercises.removeAll { $0.id == e.id }
            d.customExercises.append(e)
        }
    }

    func saveRoutine(_ r: MobilityRoutine) {
        update { d in
            d.customRoutines.removeAll { $0.id == r.id }
            d.customRoutines.append(r)
        }
    }

    // MARK: Körper, Ernährung, Spiele, Tests

    func addWeight(_ kg: Double, date: Date = Date()) {
        let source: DataSource = isDemo ? .demo : .manuell   // vor dem Schreibzugriff lesen (Exklusivität)
        update { $0.metrics.append(MetricSample(type: .gewicht, value: kg, date: date, source: source)) }
        if data.settings.writeWorkoutsToHealth && !isDemo { Task { await health.saveWeight(kg, date: date) } }
    }

    func addMetric(_ type: MetricType, value: Double, date: Date = Date()) {
        let source: DataSource = isDemo ? .demo : .manuell
        update { $0.metrics.append(MetricSample(type: type, value: value, date: date, source: source)) }
    }

    func deleteMetric(_ id: UUID) { update { $0.metrics.removeAll { $0.id == id } } }

    // MARK: Integrationen

    func syncHealth() async {
        guard data.settings.healthKitEnabled, !isDemo else { return }
        do {
            let since = calendar.date(byAdding: .day, value: -45, to: Date()) ?? Date()
            let samples = try await health.fetch(since: since)
            let delivered = Array(Set(samples.map(\.type))).sorted { $0.rawValue < $1.rawValue }
            update { d in
                d.metrics = GarminMapping.merge(samples, into: d.metrics)
                d.syncStatus.removeAll { $0.source == .appleHealth }
                d.syncStatus.append(SyncStatus(source: .appleHealth, state: .verbunden, lastSync: Date(),
                                               message: "\(samples.count) Werte gelesen", deliveredMetrics: delivered))
            }
        } catch {
            update { d in
                d.syncStatus.removeAll { $0.source == .appleHealth }
                d.syncStatus.append(SyncStatus(source: .appleHealth, state: .fehler, lastSync: nil, message: error.localizedDescription))
            }
        }
    }

    func syncGarmin() async {
        guard !isDemo else { return }
        let status = await garmin.sync(relayURL: data.settings.garminRelayURL)
        update { d in
            d.metrics = GarminMapping.merge(status.samples, into: d.metrics)
            d.syncStatus.removeAll { $0.source == .garmin }
            d.syncStatus.append(status.status)
        }
    }

    func syncAll() async {
        await syncHealth()
        if !data.settings.garminRelayURL.isEmpty { await syncGarmin() }
        applyReadinessToToday()
    }

    func status(for source: DataSource) -> SyncStatus {
        data.syncStatus.first { $0.source == source } ?? SyncStatus(source: source)
    }

    // MARK: Datenschutz

    func importData(_ imported: AppData) {
        var d = imported
        d.settings.demoMode = false
        data = d
        catalog = Catalog(data: d)
        persist()
    }

    func deleteAllData() {
        try? realStore.deleteAll(mediaDirectory: MediaStore.directory)
        try? demoStore.deleteAll()
        UserDefaults.standard.removeObject(forKey: Self.skippedKey)
        KeychainStore.deleteAll()
        SharedStore.save(.placeholder)
        data = AppData()
        catalog = Catalog(data: data)
        activeSessionID = nil
    }

    // MARK: Widgets

    func refreshWidgets() {
        let r = readiness()
        let p = TrainingStats.progress(events: data.events, on: Date(), calendar: calendar)
        let next = upcomingEvents(days: 7).first { $0.start > Date() }
        SharedStore.save(WidgetSnapshot(updatedAt: Date(), readinessScore: r.score, readinessLabel: r.level.label,
                                        nextEventTitle: next?.title, nextEventDate: next?.start, todayDone: p.todayDone,
                                        todayTotal: p.todayTotal, weekDone: p.weekDone, weekTotal: p.weekTotal, isDemo: isDemo))
        #if canImport(WidgetKit)
        WidgetCenter.shared.reloadAllTimelines()
        #endif
    }
}
