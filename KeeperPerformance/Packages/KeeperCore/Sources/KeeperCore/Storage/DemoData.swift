import Foundation

/// Erzeugt eindeutig gekennzeichnete Beispieldaten für den Demo-Modus.
/// Alle Messwerte tragen die Quelle `.demo`, alle Einheiten/Check-ins `isDemo = true`.
/// Beim Verlassen des Demo-Modus werden sie vollständig entfernt (`DemoData.strip`).
public enum DemoData {

    public static let demoProfile = AthleteProfile(
        name: "Demo-Torhüter", age: 22, heightCm: 189, weightKg: 86, trainingLevel: .fortgeschritten,
        league: "Oberliga (Demo)", goals: [.explosivkraft, .hueftbeweglichkeit, .reaktion, .verletzungspraevention],
        gameDays: [.samstag], garminModel: "Demo-Uhr", seasonPhase: .wettkampfphase, weightGoal: .halten, targetWeightKg: 86)

    /// Deterministischer Zufallsgenerator, damit Demo-Daten reproduzierbar sind.
    struct Rng {
        var state: UInt64
        mutating func next() -> Double {
            state = state &* 6364136223846793005 &+ 1442695040888963407
            return Double((state >> 33) % 10_000) / 10_000
        }
        mutating func range(_ a: Double, _ b: Double) -> Double { a + (b - a) * next() }
    }

    public static func generate(now: Date = Date(), calendar: Calendar = .keeper) -> AppData {
        var rng = Rng(state: 42)
        var data = AppData(profile: demoProfile)
        data.settings.demoMode = true
        let today = calendar.startOfDay(for: now)

        for back in (0..<42).reversed() {
            guard let day = calendar.date(byAdding: .day, value: -back, to: today) else { continue }
            let morning = day.addingTimeInterval(7 * 3600)
            data.metrics.append(MetricSample(type: .hrv, value: rng.range(58, 78), date: morning, source: .demo))
            data.metrics.append(MetricSample(type: .ruhepuls, value: rng.range(48, 56).rounded(), date: morning, source: .demo))
            data.metrics.append(MetricSample(type: .schlafdauer, value: rng.range(6.3, 8.6), date: morning, source: .demo))
            data.metrics.append(MetricSample(type: .schlafqualitaet, value: rng.range(60, 92).rounded(), date: morning, source: .demo))
            data.metrics.append(MetricSample(type: .bodyBattery, value: rng.range(45, 95).rounded(), date: morning, source: .demo))
            data.metrics.append(MetricSample(type: .stress, value: rng.range(20, 45).rounded(), date: day.addingTimeInterval(20 * 3600), source: .demo))
            data.metrics.append(MetricSample(type: .schritte, value: rng.range(5500, 13000).rounded(), date: day.addingTimeInterval(21 * 3600), source: .demo))
            if back % 2 == 0 {
                data.metrics.append(MetricSample(type: .gewicht, value: 86.4 - Double(42 - back) * 0.01 + rng.range(-0.4, 0.4),
                                                 date: morning, source: .demo))
            }
            if back % 7 == 0 {
                data.metrics.append(MetricSample(type: .vo2max, value: 52, date: morning, source: .demo))
            }

            // Check-ins
            data.checkIns.append(DailyCheckIn(date: morning, energy: Int(rng.range(3, 5.99)), soreness: Int(rng.range(1, 3.99)),
                                              sleepQuality: Int(rng.range(3, 5.99)), motivation: Int(rng.range(3, 5.99)),
                                              stress: Int(rng.range(1, 3.99)), wellbeing: Int(rng.range(3, 5.99)), isDemo: true))

            // Krafttraining Mo/Mi
            let wd = Weekday.of(day, calendar: calendar)
            if (wd == .montag || wd == .mittwoch) && back > 0 {
                let template = wd == .montag ? WorkoutLibrary.byID["ganzkoerper-a"]! : WorkoutLibrary.byID["explosiv"]!
                var s = WorkoutSession.start(from: template, exercises: ExerciseLibrary.byID, at: day.addingTimeInterval(17 * 3600))
                let progress = Double(42 - back) / 42
                for i in s.exercises.indices {
                    let ex = ExerciseLibrary.byID[s.exercises[i].exerciseID]
                    for j in s.exercises[i].sets.indices {
                        s.exercises[i].sets[j].completed = true
                        s.exercises[i].sets[j].completedAt = s.startedAt
                        if ex?.measure == .gewichtWiederholungen {
                            let base: Double = ex?.id == "kniebeuge" ? 100 : (ex?.id == "rumaenisches-kreuzheben" ? 90 : 26)
                            let warm = s.exercises[i].sets[j].type == .aufwaermen
                            s.exercises[i].sets[j].weightKg = ((base + base * 0.08 * progress) * (warm ? 0.6 : 1) / 2.5).rounded() * 2.5
                            s.exercises[i].sets[j].reps = s.exercises[i].sets[j].reps ?? 6
                            s.exercises[i].sets[j].rpe = warm ? nil : 7.5 + rng.range(0, 1)
                        }
                    }
                }
                s.finish(at: s.startedAt.addingTimeInterval(Double(template.estimatedMinutes) * 60), rpe: 7)
                s.isDemo = true
                data.sessions.append(s)
            }
            if wd == .samstag && back > 0 {
                data.games.append(GameRecord(date: day.addingTimeInterval(18 * 3600), opponent: "Demo-Gegner \(42 - back)",
                                             homeGame: back % 14 == 0, minutesPlayed: Int(rng.range(30, 60)),
                                             saves: Int(rng.range(8, 16)), goalsAgainst: Int(rng.range(18, 30)),
                                             sevenMeterSaves: Int(rng.range(0, 3)), sevenMeterFaced: 4,
                                             rating: Int(rng.range(5, 9)), isDemo: true))
            }
            if back % 3 == 0 {
                data.mobilityCompletions.append(MobilityCompletion(routineID: "mob-10-huefte", date: day.addingTimeInterval(9 * 3600),
                                                                   seconds: 600, isDemo: true))
            }
        }
        // Leistungstests
        for (i, back) in [35, 7].enumerated() {
            guard let d = calendar.date(byAdding: .day, value: -back, to: today) else { continue }
            data.tests.append(PerformanceTestResult(type: .countermovementJump, date: d, value: 44 + Double(i) * 2, isDemo: true))
            data.tests.append(PerformanceTestResult(type: .shuffle5105, date: d, value: 5.1 - Double(i) * 0.12, isDemo: true))
            data.tests.append(PerformanceTestResult(type: .reaktionLineal, date: d, value: 17 - Double(i), isDemo: true))
            data.tests.append(PerformanceTestResult(type: .sitAndReach, date: d, value: 4 + Double(i) * 3, isDemo: true))
        }
        data.syncStatus = [SyncStatus(source: .demo, state: .verbunden, lastSync: now, message: "Beispieldaten – keine echten Messwerte")]
        return data
    }

    /// Entfernt alle Demo-Inhalte, echte Nutzerdaten bleiben unberührt.
    public static func strip(_ data: AppData) -> AppData {
        var d = data
        d.metrics.removeAll { $0.source == .demo }
        d.sessions.removeAll(where: \.isDemo)
        d.checkIns.removeAll(where: \.isDemo)
        d.games.removeAll(where: \.isDemo)
        d.tests.removeAll(where: \.isDemo)
        d.mobilityCompletions.removeAll(where: \.isDemo)
        d.syncStatus.removeAll { $0.source == .demo }
        d.settings.demoMode = false
        return d
    }
}
