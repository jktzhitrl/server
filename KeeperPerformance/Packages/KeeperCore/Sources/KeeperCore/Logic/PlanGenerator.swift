import Foundation

/// Ergebnis einer Planung: neue Ereignisliste + nachvollziehbares Änderungsprotokoll.
public struct PlanResult {
    public var events: [CalendarEvent]
    public var changes: [PlanChange]
}

/// Intelligenter Trainingsplaner.
///
/// Regeln (alle in `autoReason` begründet):
/// - Fixe Termine (Mannschaftstraining, Spiele, persönliche Termine, manuell angelegte oder fixierte Einträge)
///   werden nie verändert.
/// - Kein intensives Kraft-/Sprungtraining am Spieltag, am Vortag (MD-1) und am Tag danach (MD+1).
/// - Zwei Tage vor dem Spiel (MD-2) höchstens eine kurze Kraft-Erhalt-Einheit (Wettkampfphase).
/// - Keine zwei Krafteinheiten an aufeinanderfolgenden Tagen.
/// - Anzahl der Krafteinheiten nach Saisonphase, begrenzt durch die verfügbare Zeit.
/// - Tag nach dem Spiel: aktive Regeneration. Freie Tage: kurze Mobility.
public struct PlanGenerator {
    public var calendar: Calendar

    public init(calendar: Calendar = .keeper) {
        self.calendar = calendar
    }

    // MARK: Wiederkehrende Termine

    /// Stabile ID für Spieltage aus dem Profil (pro Wochentag).
    public static func gameRecurringID(_ weekday: Weekday) -> UUID {
        UUID(uuidString: String(format: "6A4D0000-0000-0000-0000-0000000000%02d", weekday.rawValue))!
    }

    public static func recurrenceKey(_ id: UUID, day: Date, calendar: Calendar = .keeper) -> String {
        let c = calendar.dateComponents([.year, .month, .day], from: day)
        return "\(id.uuidString)-\(c.year ?? 0)-\(c.month ?? 0)-\(c.day ?? 0)"
    }

    /// Legt Mannschaftstrainings und Spiele der Woche an, sofern noch nicht vorhanden bzw. nicht bewusst gelöscht.
    public func materializeRecurring(weekStart: Date, profile: AthleteProfile, events: [CalendarEvent],
                                     skipped: Set<String>) -> [CalendarEvent] {
        var result = events
        let monday = startOfWeek(weekStart)
        for offset in 0..<7 {
            guard let day = calendar.date(byAdding: .day, value: offset, to: monday) else { continue }
            let weekday = Weekday.of(day, calendar: calendar)
            var templates = profile.recurringSessions.filter { $0.weekday == weekday }
            if profile.gameDays.contains(weekday) {
                templates.append(RecurringSession(id: Self.gameRecurringID(weekday), kind: .spiel, title: "Spiel",
                                                  weekday: weekday, start: profile.defaultGameTime, durationMinutes: 90,
                                                  intensity: .hoch))
            }
            for r in templates {
                let key = Self.recurrenceKey(r.id, day: day, calendar: calendar)
                if skipped.contains(key) { continue }
                let exists = result.contains { $0.recurringID == r.id && calendar.isDate($0.start, inSameDayAs: day) }
                if exists { continue }
                result.append(CalendarEvent(kind: r.kind, title: r.title, start: r.start.on(day, calendar: calendar),
                                            durationMinutes: r.durationMinutes, intensity: r.intensity,
                                            important: r.kind == .spiel, source: .wiederkehrend, recurringID: r.id))
            }
        }
        return result.sorted { $0.start < $1.start }
    }

    // MARK: Wochenplan

    public func planWeek(weekStart: Date, profile: AthleteProfile, events: [CalendarEvent],
                         templates: [String: WorkoutTemplate], now: Date = Date()) -> PlanResult {
        let monday = startOfWeek(weekStart)
        guard let nextMonday = calendar.date(byAdding: .day, value: 7, to: monday) else {
            return PlanResult(events: events, changes: [])
        }
        let todayStart = calendar.startOfDay(for: now)
        var changes: [PlanChange] = []

        // 1. Alte, noch nicht erledigte automatische Einträge ab heute entfernen (werden neu berechnet).
        var kept: [CalendarEvent] = []
        var removedAuto: [CalendarEvent] = []
        for e in events {
            let inWeek = e.start >= monday && e.start < nextMonday
            if inWeek, e.source == .automatisch, !e.locked, !e.isCompleted, e.start >= todayStart {
                removedAuto.append(e)
            } else {
                kept.append(e)
            }
        }

        // 2. Spieltage dieser und angrenzender Wochen bestimmen
        let gameDays = kept.filter { $0.kind == .spiel }.map { calendar.startOfDay(for: $0.start) }
        func daysToNextGame(_ day: Date) -> Int? {
            gameDays.compactMap { g -> Int? in
                let d = calendar.dateComponents([.day], from: day, to: g).day ?? 0
                return d >= 0 ? d : nil
            }.min()
        }
        func daysSinceLastGame(_ day: Date) -> Int? {
            gameDays.compactMap { g -> Int? in
                let d = calendar.dateComponents([.day], from: g, to: day).day ?? 0
                return d >= 0 ? d : nil
            }.min()
        }

        struct DayInfo {
            var date: Date
            var weekday: Weekday
            var md: Int?        // Tage bis zum Spiel
            var post: Int?      // Tage seit dem Spiel
            var hasTeamTraining: Bool
            var hasFixedStrength: Bool
            var busyMinutes: Int
            var hasAnyTrainingEvent: Bool
        }
        var days: [DayInfo] = []
        for offset in 0..<7 {
            guard let day = calendar.date(byAdding: .day, value: offset, to: monday) else { continue }
            let dayEvents = kept.filter { calendar.isDate($0.start, inSameDayAs: day) }
            days.append(DayInfo(date: day, weekday: Weekday.of(day, calendar: calendar), md: daysToNextGame(day),
                                post: daysSinceLastGame(day),
                                hasTeamTraining: dayEvents.contains { $0.kind == .mannschaftstraining || $0.kind == .torhuetertraining },
                                hasFixedStrength: dayEvents.contains { $0.kind == .krafttraining },
                                busyMinutes: dayEvents.reduce(0) { $0 + $1.durationMinutes },
                                hasAnyTrainingEvent: dayEvents.contains { $0.kind.isTraining }))
        }

        // 3. Krafteinheiten verteilen
        let phase = profile.seasonPhase
        let fixedStrengthCount = days.filter(\.hasFixedStrength).count
        let target = max(0, min(phase.strengthSessionsPerWeek, profile.maxExtraSessionsPerWeek) - fixedStrengthCount)
        let rotation = templateRotation(profile: profile, templates: templates)

        func strengthAllowed(_ d: DayInfo) -> (Bool, Bool) { // (erlaubt, nurKurz)
            if d.date < todayStart { return (false, false) }
            if d.md == 0 || d.md == 1 { return (false, false) }
            if d.post == 1 { return (false, false) }
            if d.hasFixedStrength { return (false, false) }
            if d.md == 2 { return (phase == .wettkampfphase, true) }
            return (true, false)
        }

        let candidates = days.enumerated().filter { strengthAllowed($0.element).0 }
            .sorted { a, b in
                func rank(_ d: DayInfo) -> Int {
                    var r = 0
                    if profile.preferredTrainingDays.contains(d.weekday) { r -= 10 }
                    if d.hasTeamTraining { r += 4 }
                    if d.md == 2 { r += 6 }
                    return r
                }
                return rank(a.element) == rank(b.element) ? a.offset < b.offset : rank(a.element) < rank(b.element)
            }

        var chosen: [Int] = days.enumerated().filter(\.element.hasFixedStrength).map(\.offset)
        var added: [CalendarEvent] = []
        var rotationIndex = 0
        for (index, info) in candidates {
            if added.filter({ $0.kind == .krafttraining }).count >= target { break }
            if chosen.contains(where: { abs($0 - index) <= 1 }) { continue }
            let shortOnly = strengthAllowed(info).1
            guard let template = shortOnly
                    ? (templates["wettkampf-kurz"] ?? rotation.first)
                    : rotation.isEmpty ? nil : rotation[rotationIndex % rotation.count] else { continue }
            if !shortOnly { rotationIndex += 1 }
            var reasons = ["\(phase.label): \(phase.strengthSessionsPerWeek) Krafteinheiten pro Woche geplant."]
            if profile.preferredTrainingDays.contains(info.weekday) { reasons.append("Bevorzugter Trainingstag.") }
            if let md = info.md { reasons.append(md == 2 ? "2 Tage vor dem Spiel: nur kurze Kraft-Erhalt-Einheit mit wenig Volumen." : "\(md) Tage bis zum nächsten Spiel.") }
            if info.hasTeamTraining { reasons.append("Am selben Tag ist Mannschaftstraining – Krafteinheit mit Abstand davor einplanen.") }
            let minutes = min(template.estimatedMinutes, profile.availableMinutesPerSession)
            added.append(CalendarEvent(kind: .krafttraining, title: template.name,
                                       start: startTime(for: info.date, profile: profile, events: kept, minutes: minutes),
                                       durationMinutes: minutes, intensity: shortOnly ? .mittel : template.intensity,
                                       templateID: template.id, source: .automatisch,
                                       autoReason: reasons.joined(separator: " ")))
            chosen.append(index)
        }

        // 4. Regeneration & Mobility
        for (index, info) in days.enumerated() where info.date >= todayStart {
            if info.post == 1 {
                added.append(CalendarEvent(kind: .regeneration, title: "Aktive Regeneration",
                                           start: profile.preferredTrainingTime.on(info.date, calendar: calendar),
                                           durationMinutes: 30, intensity: .leicht, templateID: "aktive-regeneration",
                                           source: .automatisch,
                                           autoReason: "Tag nach dem Spiel: lockere Bewegung fördert die Erholung, keine intensive Belastung."))
            } else if info.md == 0 {
                added.append(CalendarEvent(kind: .mobility, title: "Spieltag-Mobility",
                                           start: TimeOfDay(hour: 9).on(info.date, calendar: calendar), durationMinutes: 5,
                                           intensity: .leicht, mobilityRoutineID: "mob-5-spieltag", source: .automatisch,
                                           autoReason: "Spieltag: kurze Mobilisation am Morgen, Aktivierung vor dem Spiel in der Halle."))
            } else if !chosen.contains(index) && !info.hasTeamTraining {
                let routine = info.md == 1 ? "mob-10-huefte" : (profile.mobilityLevel <= 2 ? "mob-20-torhueter" : "mob-10-huefte")
                let minutes = MobilityLibrary.byID[routine]?.minutes ?? 10
                added.append(CalendarEvent(kind: .mobility, title: MobilityLibrary.byID[routine]?.name ?? "Mobility",
                                           start: profile.preferredTrainingTime.on(info.date, calendar: calendar),
                                           durationMinutes: minutes, intensity: .leicht, mobilityRoutineID: routine,
                                           source: .automatisch,
                                           autoReason: info.md == 1
                                            ? "Vortag des Spiels: nur leichte Mobility, um frisch zu bleiben."
                                            : "Trainingsfreier Tag: Beweglichkeit verbessern ohne zusätzliche Ermüdung."
                                              + (profile.mobilityLevel <= 2 ? " Längere Routine, da Beweglichkeit als Priorität angegeben." : "")))
            }
        }

        // 5. Änderungsprotokoll: unveränderte automatische Einträge nicht als Änderung melden
        func sameSlot(_ a: CalendarEvent, _ b: CalendarEvent) -> Bool {
            a.kind == b.kind && a.templateID == b.templateID && a.mobilityRoutineID == b.mobilityRoutineID
                && calendar.isDate(a.start, inSameDayAs: b.start)
        }
        var finalAdded: [CalendarEvent] = []
        for var e in added {
            if let old = removedAuto.first(where: { sameSlot($0, e) }) {
                e.id = old.id
                e.start = old.start
                finalAdded.append(e)
            } else {
                finalAdded.append(e)
                changes.append(PlanChange(action: .hinzugefuegt, eventID: e.id,
                                          summary: "\(e.kind.label): \(e.title) am \(dayLabel(e.start))",
                                          reason: e.autoReason ?? ""))
            }
        }
        for old in removedAuto where !added.contains(where: { sameSlot(old, $0) }) {
            changes.append(PlanChange(action: .entfernt, eventID: old.id,
                                      summary: "\(old.title) am \(dayLabel(old.start))",
                                      reason: "Neuberechnung des Wochenplans (geänderte Termine oder Profilangaben).",
                                      previous: old))
        }

        return PlanResult(events: (kept + finalAdded).sorted { $0.start < $1.start }, changes: changes)
    }

    // MARK: Tagesanpassung nach Erholung

    /// Passt heutige, nicht fixierte Einheiten an Erholung und Beschwerden an.
    public func adjustForReadiness(day: Date, events: [CalendarEvent], readiness: ReadinessResult) -> PlanResult {
        var result = events
        var changes: [PlanChange] = []
        for (i, e) in events.enumerated() where calendar.isDate(e.start, inSameDayAs: day) {
            // Nur automatisch geplante, nicht fixierte Krafteinheiten werden selbstständig angepasst.
            // Manuelle Einträge bleiben unverändert; dafür zeigt das Dashboard einen Hinweis.
            guard !e.locked, !e.isCompleted, e.kind == .krafttraining, e.source == .automatisch else { continue }
            if readiness.level == .rot || (readiness.blockProgression && e.intensity == .hoch) {
                var changed = e
                changed.kind = .regeneration
                changed.title = readiness.level == .rot ? "Regeneration statt \(e.title)" : "Mobility statt \(e.title)"
                changed.templateID = readiness.level == .rot ? "aktive-regeneration" : nil
                changed.mobilityRoutineID = readiness.level == .rot ? nil : "mob-20-torhueter"
                changed.intensity = .leicht
                changed.durationMinutes = readiness.level == .rot ? 35 : 20
                let why = readiness.level == .rot
                    ? "Erholungswerte heute niedrig (\(Int(readiness.score ?? 0))/100)."
                    : "Beschwerden oder starker Muskelkater angegeben – keine intensive Belastung."
                changed.autoReason = why + " Du kannst die ursprüngliche Einheit jederzeit wiederherstellen."
                result[i] = changed
                changes.append(PlanChange(action: .angepasst, eventID: e.id, summary: "\(e.title) → \(changed.title)",
                                          reason: why, previous: e))
            } else if readiness.level == .gelb && e.intensity == .hoch {
                var changed = e
                changed.intensity = .mittel
                changed.autoReason = "Erholung eingeschränkt: Einheit mit reduziertem Umfang (1 Satz weniger, RPE max. 7)."
                result[i] = changed
                changes.append(PlanChange(action: .angepasst, eventID: e.id, summary: "\(e.title): Intensität hoch → mittel",
                                          reason: changed.autoReason ?? "", previous: e))
            }
        }
        return PlanResult(events: result, changes: changes)
    }

    /// Macht eine Änderung rückgängig (stellt den vorherigen Zustand wieder her).
    public func undo(_ change: PlanChange, in events: [CalendarEvent]) -> [CalendarEvent] {
        var result = events
        switch change.action {
        case .hinzugefuegt:
            result.removeAll { $0.id == change.eventID }
        case .angepasst, .entfernt:
            guard var prev = change.previous else { return result }
            prev.locked = true   // nach manuellem Rückgängigmachen nicht erneut automatisch ändern
            result.removeAll { $0.id == change.eventID }
            result.append(prev)
        }
        return result.sorted { $0.start < $1.start }
    }

    // MARK: Hilfen

    public func startOfWeek(_ date: Date) -> Date {
        calendar.dateInterval(of: .weekOfYear, for: date)?.start ?? calendar.startOfDay(for: date)
    }

    func dayLabel(_ date: Date) -> String {
        let f = DateFormatter()
        f.locale = Locale(identifier: "de_DE")
        f.dateFormat = "EEEE, d. MMM"
        f.calendar = calendar
        return f.string(from: date)
    }

    func startTime(for day: Date, profile: AthleteProfile, events: [CalendarEvent], minutes: Int) -> Date {
        var start = profile.preferredTrainingTime.on(day, calendar: calendar)
        let dayEvents = events.filter { calendar.isDate($0.start, inSameDayAs: day) }.sorted { $0.start < $1.start }
        for e in dayEvents {
            let end = start.addingTimeInterval(Double(minutes) * 60)
            let overlaps = start < e.end && end > e.start
            let tooClose = e.kind.isTraining && abs(e.start.timeIntervalSince(end)) < 2 * 3600 && e.start >= end
            if overlaps || tooClose {
                // mind. 3 h vor dem Termin, sonst danach
                let before = e.start.addingTimeInterval(-Double(minutes) * 60 - 3 * 3600)
                if calendar.isDate(before, inSameDayAs: day), calendar.component(.hour, from: before) >= 7 {
                    start = before
                } else {
                    start = e.end.addingTimeInterval(1800)
                }
            }
        }
        return start
    }

    /// Reihenfolge der Krafteinheiten je nach Phase und Gerätezugang.
    func templateRotation(profile: AthleteProfile, templates: [String: WorkoutTemplate]) -> [WorkoutTemplate] {
        let ids: [String]
        if profile.gymAccess {
            switch profile.seasonPhase {
            case .saisonvorbereitung: ids = ["unterkoerper", "oberkoerper", "explosiv"]
            case .wettkampfphase: ids = ["explosiv", "ganzkoerper-b"]
            case .saisonpause: ids = ["ganzkoerper-a", "ganzkoerper-b", "plyometrie"]
            case .uebergang: ids = ["zuhause-ohne-geraete"]
            }
        } else {
            ids = profile.hallAccess ? ["zuhause-ohne-geraete", "torhueter-athletik"] : ["zuhause-ohne-geraete", "stabilisation"]
        }
        return ids.compactMap { templates[$0] }
            .filter { $0.estimatedMinutes <= profile.availableMinutesPerSession + 15 || templates.count == 1 }
            .ifEmpty(templates["zuhause-ohne-geraete"].map { [$0] } ?? [])
    }
}

extension Array {
    func ifEmpty(_ fallback: @autoclosure () -> [Element]) -> [Element] { isEmpty ? fallback() : self }
}
