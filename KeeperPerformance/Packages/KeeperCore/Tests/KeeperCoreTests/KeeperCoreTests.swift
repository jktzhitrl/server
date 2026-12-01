import XCTest
@testable import KeeperCore

final class LibraryTests: XCTestCase {
    func testExerciseIDsUniqueAndReferencesValid() {
        let ids = ExerciseLibrary.all.map(\.id)
        XCTAssertEqual(ids.count, Set(ids).count, "Doppelte Übungs-IDs")
        XCTAssertGreaterThanOrEqual(ids.count, 60)
        for ex in ExerciseLibrary.all {
            for ref in ex.alternativeIDs + [ex.easierVariantID, ex.harderVariantID].compactMap({ $0 }) {
                XCTAssertNotNil(ExerciseLibrary.byID[ref], "\(ex.id) verweist auf unbekannte Übung \(ref)")
            }
            XCTAssertFalse(ex.instructions.isEmpty, "\(ex.id) ohne Anleitung")
            XCTAssertFalse(ex.keeperBenefit.isEmpty, "\(ex.id) ohne Torhüter-Nutzen")
            XCTAssertFalse(ex.primaryMuscles.isEmpty, "\(ex.id) ohne Muskelgruppe")
            XCTAssertTrue((1...3).contains(ex.difficulty))
        }
    }

    func testTemplatesReferenceExistingExercises() {
        let ids = WorkoutLibrary.all.map(\.id)
        XCTAssertEqual(ids.count, Set(ids).count)
        XCTAssertGreaterThanOrEqual(ids.count, 20)
        for t in WorkoutLibrary.all {
            XCTAssertFalse(t.blocks.isEmpty)
            for id in t.exerciseIDs { XCTAssertNotNil(ExerciseLibrary.byID[id], "\(t.id): \(id) fehlt") }
        }
        // Jeder Einheitentyp aus dem Auftrag ist vorhanden
        let types = Set(WorkoutLibrary.all.map(\.type))
        for required: WorkoutType in [.ganzkoerper, .oberkoerper, .unterkoerper, .push, .pull, .legs, .explosiv, .plyometrie,
                                      .torhueterAthletik, .reaktion, .koordination, .stabilisation, .core, .ausdauer, .mobility,
                                      .stretching, .aktiveRegeneration, .warmup, .spielAktivierung, .cooldown, .zuhauseOhneGeraete] {
            XCTAssertTrue(types.contains(required), "Typ \(required) fehlt")
        }
    }

    func testMobilityRoutinesCoverAllTimeWindows() {
        for r in MobilityLibrary.all {
            for s in r.steps { XCTAssertNotNil(ExerciseLibrary.byID[s.exerciseID], "\(r.id): \(s.exerciseID) fehlt") }
        }
        for minutes in [5, 10, 15, 20, 30] {
            XCTAssertFalse(MobilityLibrary.routines(forMinutes: minutes).isEmpty, "Keine Routine für \(minutes) min")
        }
        let focus = Set(MobilityLibrary.all.flatMap(\.focus))
        XCTAssertEqual(focus, Set(MobilityFocus.allCases))
    }

    func testCatalogOverridesAndDuplicate() {
        var data = AppData()
        var edited = WorkoutLibrary.byID["core"]!
        edited.name = "Mein Core"
        data.customTemplates = [edited]
        data.favoriteTemplateIDs = ["push"]
        let catalog = Catalog(data: data)
        XCTAssertEqual(catalog.templates["core"]?.name, "Mein Core")
        XCTAssertTrue(catalog.templates["push"]?.isFavorite ?? false)
        let copy = edited.duplicated()
        XCTAssertNotEqual(copy.id, edited.id)
        XCTAssertTrue(copy.isCustom)
        XCTAssertNotEqual(copy.blocks.first?.id, edited.blocks.first?.id)
    }

    func testRepRangeParsing() {
        XCTAssertEqual(RepRange.parse("6–8"), 6...8)
        XCTAssertEqual(RepRange.parse("8-10 pro Seite"), 8...10)
        XCTAssertEqual(RepRange.parse("5"), 5...5)
        XCTAssertNil(RepRange.parse("30 s"))
        XCTAssertNil(RepRange.parse("20–30 s pro Seite"))
        XCTAssertNil(RepRange.parse("30 m"))
        XCTAssertNil(RepRange.parse("2 min"))
    }
}

final class SessionTests: XCTestCase {
    func testStartFromTemplateCreatesSets() {
        let t = WorkoutLibrary.byID["ganzkoerper-a"]!
        let s = WorkoutSession.start(from: t, exercises: ExerciseLibrary.byID)
        let squat = s.exercises.first { $0.exerciseID == "kniebeuge" }!
        XCTAssertEqual(squat.sets.filter { $0.type == .aufwaermen }.count, 2)
        XCTAssertEqual(squat.sets.filter { $0.type == .arbeit }.count, 4)
        // Supersatz: Anzahl Sätze = Runden
        let bench = s.exercises.first { $0.exerciseID == "bankdruecken" }!
        XCTAssertEqual(bench.sets.count, 3)
    }

    func testPauseResumeExcludesPausedTime() {
        let start = Date(timeIntervalSince1970: 0)
        var s = WorkoutSession(name: "Test", type: .core, startedAt: start)
        s.pause(at: start.addingTimeInterval(600))
        XCTAssertEqual(s.status, .pausiert)
        s.resume(at: start.addingTimeInterval(900))
        s.finish(at: start.addingTimeInterval(1800), rpe: 6)
        XCTAssertEqual(s.activeSeconds(), 1500, accuracy: 0.1)
        XCTAssertEqual(s.load ?? 0, 6 * 25, accuracy: 0.1)
    }

    func testOneRepMaxAndRecords() {
        let set = SetLog(reps: 5, weightKg: 100, completed: true)
        XCTAssertEqual(set.estimatedOneRepMax ?? 0, 116.67, accuracy: 0.1)

        let s1 = makeSession(daysAgo: 7, weight: 100, reps: 5)
        let s2 = makeSession(daysAgo: 0, weight: 105, reps: 5)
        let new = RecordTracker.newRecords(in: s2, previous: [s1])
        XCTAssertTrue(new.contains { $0.kind == .schwerstesGewicht && $0.value == 105 })
        XCTAssertTrue(RecordTracker.newRecords(in: s1, previous: []).isEmpty, "Erste Ausführung ist kein Rekord")
    }
}

func makeSession(daysAgo: Int, exercise: String = "kniebeuge", weight: Double, reps: Int, rpe: Double = 7.5,
                 sets: Int = 3, now: Date = Date()) -> WorkoutSession {
    let start = now.addingTimeInterval(-Double(daysAgo) * 86400 - 3600)
    var s = WorkoutSession(name: "Test", type: .unterkoerper, startedAt: start)
    s.exercises = [ExerciseLog(exerciseID: exercise, sets: (0..<sets).map { _ in
        SetLog(reps: reps, weightKg: weight, rpe: rpe, rir: 2, completed: true)
    })]
    s.finish(at: start.addingTimeInterval(3000), rpe: 7)
    return s
}

final class ProgressionTests: XCTestCase {
    let squat = ExerciseLibrary.byID["kniebeuge"]!

    func testIncreaseWhenTopOfRangeReached() {
        let h = [makeSession(daysAgo: 3, weight: 100, reps: 6)]
        let s = ProgressionEngine().suggest(for: squat, plannedReps: "4–6", history: h, blockProgression: false)
        XCTAssertEqual(s.kind, .steigern)
        XCTAssertEqual(s.weightKg, 102.5)
    }

    func testRepsFirstWithinRange() {
        let h = [makeSession(daysAgo: 3, weight: 100, reps: 4)]
        let s = ProgressionEngine().suggest(for: squat, plannedReps: "4–6", history: h, blockProgression: false)
        XCTAssertEqual(s.kind, .wiederholungenSteigern)
        XCTAssertEqual(s.targetReps, 5)
    }

    func testNoIncreaseWithPain() {
        let h = [makeSession(daysAgo: 3, weight: 100, reps: 6)]
        let s = ProgressionEngine().suggest(for: squat, plannedReps: "4–6", history: h, blockProgression: true)
        XCTAssertNotEqual(s.kind, .steigern)
        XCTAssertLessThanOrEqual(s.weightKg ?? 0, 100)
    }

    func testReduceWhenBelowRange() {
        let h = [makeSession(daysAgo: 3, weight: 110, reps: 2, rpe: 10)]
        let s = ProgressionEngine().suggest(for: squat, plannedReps: "4–6", history: h, blockProgression: false)
        XCTAssertEqual(s.kind, .reduzieren)
        XCTAssertEqual(s.weightKg, 107.5)
    }

    func testFirstSession() {
        let s = ProgressionEngine().suggest(for: squat, plannedReps: "4–6", history: [], blockProgression: false)
        XCTAssertEqual(s.kind, .ersteEinheit)
    }
}

final class ReadinessTests: XCTestCase {
    let now = Date()

    func testNoDataGivesUnknownAndNoInventedValues() {
        let r = ReadinessEngine().evaluate(on: now, metrics: [], checkIn: nil, sessions: [])
        XCTAssertNil(r.score)
        XCTAssertEqual(r.level, .unbekannt)
        XCTAssertTrue(r.missing.contains("HRV"))
        XCTAssertTrue(r.missing.contains("Body Battery"))
    }

    func testPainBlocksProgressionAndCapsScore() {
        let c = DailyCheckIn(date: now, energy: 5, soreness: 1, sleepQuality: 5, motivation: 5, stress: 1, wellbeing: 5,
                             pains: [PainReport(area: .leiste, intensity: 4)])
        let r = ReadinessEngine().evaluate(on: now, metrics: [], checkIn: c, sessions: [])
        XCTAssertTrue(r.blockProgression)
        XCTAssertLessThanOrEqual(r.score ?? 100, 60)
        XCTAssertFalse(r.warnings.isEmpty)
    }

    func testLowHRVAndShortSleepGiveRed() {
        var m: [MetricSample] = []
        for d in 1...14 {
            let date = now.addingTimeInterval(-Double(d) * 86400)
            m.append(MetricSample(type: .hrv, value: 70, date: date, source: .appleHealth))
            m.append(MetricSample(type: .ruhepuls, value: 50, date: date, source: .appleHealth))
        }
        m.append(MetricSample(type: .hrv, value: 50, date: now.addingTimeInterval(-3600), source: .appleHealth))
        m.append(MetricSample(type: .ruhepuls, value: 58, date: now.addingTimeInterval(-3600), source: .appleHealth))
        m.append(MetricSample(type: .schlafdauer, value: 5.2, date: now.addingTimeInterval(-3600), source: .appleHealth))
        let r = ReadinessEngine().evaluate(on: now, metrics: m, checkIn: nil, sessions: [])
        XCTAssertEqual(r.level, .rot)
        XCTAssertTrue(r.missing.contains("Body Battery"))
    }

    func testGoodValuesGiveGreen() {
        let c = DailyCheckIn(date: now, energy: 5, soreness: 1, sleepQuality: 5, motivation: 5, stress: 1, wellbeing: 5)
        let m = [MetricSample(type: .schlafdauer, value: 8.5, date: now.addingTimeInterval(-3600), source: .manuell)]
        let r = ReadinessEngine().evaluate(on: now, metrics: m, checkIn: c, sessions: [])
        XCTAssertEqual(r.level, .gruen)
    }
}

final class PlannerTests: XCTestCase {
    let cal = Calendar.keeper
    var monday: Date {
        // fester Montag in der Zukunft relativ zu "now"
        var c = DateComponents(); c.year = 2030; c.month = 1; c.day = 7  // 7.1.2030 = Montag
        return cal.date(from: c)!
    }

    func makeProfile(phase: SeasonPhase) -> AthleteProfile {
        var p = AthleteProfile()
        p.seasonPhase = phase
        p.gameDays = [.samstag]
        p.preferredTrainingDays = [.montag, .mittwoch, .freitag]
        p.maxExtraSessionsPerWeek = 3
        return p
    }

    func plan(phase: SeasonPhase) -> [CalendarEvent] {
        let gen = PlanGenerator(calendar: cal)
        let p = makeProfile(phase: phase)
        let base = gen.materializeRecurring(weekStart: monday, profile: p, events: [], skipped: [])
        return gen.planWeek(weekStart: monday, profile: p, events: base, templates: WorkoutLibrary.byID,
                            now: monday.addingTimeInterval(-86400)).events
    }

    func testRecurringSessionsAndGames() {
        let events = plan(phase: .wettkampfphase)
        XCTAssertEqual(events.filter { $0.kind == .mannschaftstraining }.count, 2)
        XCTAssertEqual(events.filter { $0.kind == .spiel }.count, 1)
    }

    func testNoStrengthNearGames() {
        for phase in SeasonPhase.allCases {
            let events = plan(phase: phase)
            let strength = events.filter { $0.kind == .krafttraining }
            for e in strength {
                let wd = Weekday.of(e.start, calendar: cal)
                XCTAssertNotEqual(wd, .samstag, "Kein Krafttraining am Spieltag")
                XCTAssertNotEqual(wd, .freitag, "Kein Krafttraining am Vortag (MD-1)")
                XCTAssertNotEqual(wd, .sonntag, "Kein Krafttraining am Tag nach dem Spiel")
                XCTAssertNotNil(e.autoReason, "Automatische Einheiten brauchen eine Begründung")
            }
            // keine aufeinanderfolgenden Krafttage
            let days = strength.map { cal.ordinality(of: .day, in: .era, for: $0.start)! }.sorted()
            for (a, b) in zip(days, days.dropFirst()) { XCTAssertGreaterThan(b - a, 1) }
            XCTAssertLessThanOrEqual(strength.count, phase.strengthSessionsPerWeek)
        }
    }

    func testRecoveryAfterGame() {
        let events = plan(phase: .wettkampfphase)
        XCTAssertTrue(events.contains { $0.kind == .regeneration && Weekday.of($0.start, calendar: cal) == .sonntag })
    }

    func testManualAndLockedEventsAreKept() {
        let gen = PlanGenerator(calendar: cal)
        let p = makeProfile(phase: .saisonvorbereitung)
        let manual = CalendarEvent(kind: .termin, title: "Uni", start: monday.addingTimeInterval(10 * 3600), durationMinutes: 120)
        let locked = CalendarEvent(kind: .krafttraining, title: "Fix", start: monday.addingTimeInterval(2 * 86400 + 17 * 3600),
                                   durationMinutes: 60, source: .automatisch, locked: true)
        let r = gen.planWeek(weekStart: monday, profile: p, events: [manual, locked], templates: WorkoutLibrary.byID,
                             now: monday.addingTimeInterval(-86400))
        XCTAssertTrue(r.events.contains(manual))
        XCTAssertTrue(r.events.contains(locked))
    }

    func testReplanIsStable() {
        let gen = PlanGenerator(calendar: cal)
        let p = makeProfile(phase: .wettkampfphase)
        let base = gen.materializeRecurring(weekStart: monday, profile: p, events: [], skipped: [])
        let first = gen.planWeek(weekStart: monday, profile: p, events: base, templates: WorkoutLibrary.byID, now: monday.addingTimeInterval(-86400))
        let second = gen.planWeek(weekStart: monday, profile: p, events: first.events, templates: WorkoutLibrary.byID, now: monday.addingTimeInterval(-86400))
        XCTAssertTrue(second.changes.isEmpty, "Zweite Planung ohne Änderungen darf nichts melden")
        XCTAssertEqual(first.events.map(\.id).sorted { $0.uuidString < $1.uuidString },
                       second.events.map(\.id).sorted { $0.uuidString < $1.uuidString })
    }

    func testReadinessAdjustmentAndUndo() {
        let gen = PlanGenerator(calendar: cal)
        let day = monday.addingTimeInterval(17 * 3600)
        let e = CalendarEvent(kind: .krafttraining, title: "Unterkörper", start: day, durationMinutes: 60, intensity: .hoch,
                              templateID: "unterkoerper", source: .automatisch)
        let red = ReadinessResult(score: 30, level: .rot, components: [], missing: [], blockProgression: false,
                                  warnings: [], recommendation: "")
        let r = gen.adjustForReadiness(day: day, events: [e], readiness: red)
        XCTAssertEqual(r.events.first?.kind, .regeneration)
        XCTAssertEqual(r.changes.count, 1)
        let restored = gen.undo(r.changes[0], in: r.events)
        XCTAssertEqual(restored.first?.kind, .krafttraining)
        XCTAssertTrue(restored.first?.locked ?? false)
    }
}

final class IntegrationAndStorageTests: XCTestCase {
    func testGarminMappingConvertsUnitsAndSkipsInvalid() throws {
        let json = """
        {"dailies":[{"summaryId":"d1","calendarDate":"2026-11-30","startTimeInSeconds":1796000000,"steps":9000,
          "restingHeartRateInBeatsPerMinute":51,"averageStressLevel":-1}],
         "sleeps":[{"summaryId":"s1","startTimeInSeconds":1796000000,"durationInSeconds":27000,"overallSleepScore":{"value":82}}],
         "hrv":[{"summaryId":"h1","calendarDate":"2026-11-30","lastNightAvg":64}],
         "bodyComps":[{"summaryId":"b1","measurementTimeInSeconds":1796000000,"weightInGrams":85400}],
         "stressDetails":[{"summaryId":"st1","startTimeInSeconds":1796000000,"timeOffsetBodyBatteryValues":{"0":40,"3600":72}}]}
        """
        let payload = try JSONDecoder().decode(GarminMapping.Payload.self, from: Data(json.utf8))
        let samples = GarminMapping.samples(from: payload)
        XCTAssertEqual(samples.first { $0.type == .gewicht }?.value ?? 0, 85.4, accuracy: 0.001)
        XCTAssertEqual(samples.first { $0.type == .schlafdauer }?.value ?? 0, 7.5, accuracy: 0.001)
        XCTAssertEqual(samples.first { $0.type == .bodyBattery }?.value, 72)
        XCTAssertNil(samples.first { $0.type == .stress }, "Ungültiger Stresswert (-1) darf nicht übernommen werden")
        XCTAssertTrue(samples.allSatisfy { $0.source == .garmin })
        let merged = GarminMapping.merge(samples, into: GarminMapping.merge(samples, into: []))
        XCTAssertEqual(merged.count, samples.count, "Duplikate werden ersetzt")
    }

    func testRoundTripAndTolerantDecoding() throws {
        var data = DemoData.generate()
        data.profile?.name = "Test"
        let encoded = try DataExporter.json(data)
        let decoded = try DataExporter.importJSON(encoded)
        XCTAssertEqual(decoded.profile?.name, "Test")
        XCTAssertEqual(decoded.sessions.count, data.sessions.count)
        // Ältere/minimale Datei
        let minimal = try JSONFileStore.decoder().decode(AppData.self, from: Data("{\"schemaVersion\":1}".utf8))
        XCTAssertNil(minimal.profile)
        XCTAssertTrue(minimal.sessions.isEmpty)
    }

    func testFileStoreSaveLoadDelete() throws {
        let url = FileManager.default.temporaryDirectory.appendingPathComponent("keeper-test-\(UUID().uuidString).json")
        let store = JSONFileStore(url: url)
        var d = AppData(profile: AthleteProfile(name: "A"))
        d.checkIns = [DailyCheckIn()]
        try store.save(d)
        XCTAssertEqual(try store.load().profile?.name, "A")
        try store.deleteAll()
        XCTAssertNil(try store.load().profile)
    }

    func testCSVExport() {
        let data = DemoData.generate()
        let files = DataExporter.csvFiles(data, exercises: ExerciseLibrary.byID)
        XCTAssertNotNil(files["saetze.csv"])
        XCTAssertTrue(files["messwerte.csv"]!.contains("DEMO"))
        XCTAssertGreaterThan(files["saetze.csv"]!.split(separator: "\n").count, 10)
        XCTAssertEqual(DataExporter.escape("a;b"), "\"a;b\"")
    }

    func testDemoDataIsLabeledAndStrippable() {
        let demo = DemoData.generate()
        XCTAssertTrue(demo.metrics.allSatisfy { $0.source == .demo })
        XCTAssertTrue(demo.sessions.allSatisfy(\.isDemo))
        var mixed = demo
        mixed.metrics.append(MetricSample(type: .gewicht, value: 80, date: Date(), source: .manuell))
        let stripped = DemoData.strip(mixed)
        XCTAssertEqual(stripped.metrics.count, 1)
        XCTAssertTrue(stripped.sessions.isEmpty)
        XCTAssertFalse(stripped.settings.demoMode)
    }

    func testWeightStats() {
        let now = Date()
        let samples = (0..<20).map { i in
            MetricSample(type: .gewicht, value: 85 + Double(i) * 0.05, date: now.addingTimeInterval(-Double(19 - i) * 86400), source: .manuell)
        }
        let series = WeightStats.series(samples)
        XCTAssertEqual(series.count, 20)
        XCTAssertNotNil(series.last?.avg7)
        let trend = WeightStats.weeklyTrend(series, now: now) ?? 0
        XCTAssertEqual(trend, 0.35, accuracy: 0.05)
    }

    func testRuleCoachAnswersKeyQuestions() {
        let p = AthleteProfile()
        let ctx = CoachContext(now: Date(), profile: p,
                               readiness: ReadinessEngine().evaluate(on: Date(), metrics: [], checkIn: nil, sessions: []),
                               todaysEvents: [], upcomingEvents: [], recentSessions: [], exercises: ExerciseLibrary.byID,
                               templates: WorkoutLibrary.byID, routines: MobilityLibrary.all, checkIn: nil)
        let coach = RuleBasedCoach()
        for q in RuleBasedCoach.suggestedQuestions {
            XCTAssertFalse(coach.answer(q, context: ctx).isEmpty, q)
        }
        XCTAssertTrue(coach.answer("Welche Übungen verbessern meine seitliche Explosivkraft?", context: ctx).contains("•"))
        XCTAssertTrue(coach.answer("Ich habe Schmerzen in der Leiste", context: ctx).contains("keine Diagnosen"))
    }

    func testNutritionGoalsPlausible() {
        let g = NutritionCalculator.suggestedGoals(profile: AthleteProfile(weightKg: 85), trainingDaysPerWeek: 5)
        XCTAssertGreaterThan(g.kcal, 2400)
        XCTAssertLessThan(g.kcal, 4000)
        XCTAssertEqual(g.proteinG, 153, accuracy: 1)
    }
}

final class MetricSelectorTests: XCTestCase {
    func testPrefersGarminForHRVButKeepsAllWeights() {
        let now = Date()
        let m = [MetricSample(type: .hrv, value: 60, date: now, source: .garmin),
                 MetricSample(type: .hrv, value: 45, date: now, source: .appleHealth),
                 MetricSample(type: .schlafdauer, value: 7, date: now, source: .appleHealth),
                 MetricSample(type: .gewicht, value: 85, date: now, source: .manuell),
                 MetricSample(type: .gewicht, value: 85.2, date: now, source: .appleHealth)]
        let p = MetricSelector.preferred(m, now: now)
        XCTAssertEqual(p.filter { $0.type == .hrv }.map(\.source), [.garmin])
        XCTAssertEqual(p.filter { $0.type == .schlafdauer }.count, 1)
        XCTAssertEqual(p.filter { $0.type == .gewicht }.count, 2)
    }
}
