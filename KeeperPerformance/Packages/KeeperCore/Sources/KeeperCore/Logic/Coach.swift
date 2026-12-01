import Foundation

/// Kontext, den Coach (regelbasiert oder KI) für Empfehlungen nutzt.
public struct CoachContext {
    public var now: Date
    public var profile: AthleteProfile
    public var readiness: ReadinessResult
    public var todaysEvents: [CalendarEvent]
    public var upcomingEvents: [CalendarEvent]
    public var recentSessions: [WorkoutSession]
    public var exercises: [String: Exercise]
    public var templates: [String: WorkoutTemplate]
    public var routines: [MobilityRoutine]
    public var checkIn: DailyCheckIn?

    public init(now: Date, profile: AthleteProfile, readiness: ReadinessResult, todaysEvents: [CalendarEvent],
                upcomingEvents: [CalendarEvent], recentSessions: [WorkoutSession], exercises: [String: Exercise],
                templates: [String: WorkoutTemplate], routines: [MobilityRoutine], checkIn: DailyCheckIn?) {
        self.now = now
        self.profile = profile
        self.readiness = readiness
        self.todaysEvents = todaysEvents
        self.upcomingEvents = upcomingEvents
        self.recentSessions = recentSessions
        self.exercises = exercises
        self.templates = templates
        self.routines = routines
        self.checkIn = checkIn
    }

    public var daysToNextGame: Int? {
        let cal = Calendar.keeper
        let today = cal.startOfDay(for: now)
        return (todaysEvents + upcomingEvents).filter { $0.kind == .spiel }
            .compactMap { cal.dateComponents([.day], from: today, to: cal.startOfDay(for: $0.start)).day }
            .filter { $0 >= 0 }.min()
    }

    /// Kompakte, datensparsame Zusammenfassung (nur das, was der Coach braucht). Wird an die KI nur mit Zustimmung gesendet.
    public func summary() -> String {
        var lines: [String] = []
        lines.append("Profil: Handballtorhüter, \(profile.age) Jahre, \(Int(profile.heightCm)) cm, \(String(format: "%.1f", profile.weightKg)) kg, Niveau: \(profile.trainingLevel.label), Spielklasse: \(profile.league.isEmpty ? "k. A." : profile.league).")
        lines.append("Saisonphase: \(profile.seasonPhase.label). Ziele: \(profile.goals.map(\.label).joined(separator: ", ")).")
        if !profile.limitations.isEmpty { lines.append("Einschränkungen: \(profile.limitations.joined(separator: "; ")).") }
        lines.append("Zeit pro Einheit: \(profile.availableMinutesPerSession) min. Fitnessstudio: \(profile.gymAccess ? "ja" : "nein"), Halle: \(profile.hallAccess ? "ja" : "nein").")
        if let s = readiness.score {
            lines.append("Erholung heute: \(Int(s))/100 (\(readiness.level.label)). Bausteine: " + readiness.components.map { "\($0.name) \($0.detail)" }.joined(separator: "; ") + ".")
        } else {
            lines.append("Erholung heute: keine ausreichenden Daten.")
        }
        if !readiness.missing.isEmpty { lines.append("Nicht verfügbar: \(readiness.missing.joined(separator: ", ")).") }
        if let c = checkIn {
            lines.append("Check-in: Energie \(c.energy)/5, Muskelkater \(c.soreness)/5, Schlafqualität \(c.sleepQuality)/5, Motivation \(c.motivation)/5, Stress \(c.stress)/5.")
            if !c.pains.isEmpty { lines.append("Beschwerden: " + c.pains.map { "\($0.area.label) \($0.intensity)/10" }.joined(separator: ", ") + ".") }
        }
        if let d = daysToNextGame { lines.append("Nächstes Spiel in \(d) Tag(en).") }
        if !todaysEvents.isEmpty { lines.append("Heute geplant: " + todaysEvents.map { "\($0.kind.label) \"\($0.title)\"" }.joined(separator: ", ") + ".") }
        let recent = recentSessions.filter { $0.status == .abgeschlossen }.sorted { $0.startedAt > $1.startedAt }.prefix(5)
        if !recent.isEmpty {
            let f = DateFormatter(); f.locale = Locale(identifier: "de_DE"); f.dateFormat = "E d.M."
            lines.append("Letzte Einheiten: " + recent.map { "\(f.string(from: $0.startedAt)) \($0.name)\($0.sessionRPE.map { " RPE \(Int($0))" } ?? "")" }.joined(separator: "; ") + ".")
        }
        return lines.joined(separator: "\n")
    }
}

/// Regelbasierter Coach: funktioniert offline und ohne KI. Antworten werden als „Regelbasierte Empfehlung" gekennzeichnet.
public struct RuleBasedCoach {
    public init() {}

    public static let suggestedQuestions = [
        "Was sollte ich heute trainieren?",
        "Welche Mobility-Routine ist heute sinnvoll?",
        "Wie trainiere ich zwei Tage vor einem Spiel?",
        "Welche Übungen verbessern meine seitliche Explosivkraft?",
        "Sollte ich heute Krafttraining machen oder regenerieren?"
    ]

    public func answer(_ question: String, context ctx: CoachContext) -> String {
        let q = question.lowercased()
        if q.contains("schmerz") || q.contains("verletz") || q.contains("weh") {
            return painAnswer(ctx)
        }
        if q.contains("mobility") || q.contains("beweglich") || q.contains("dehn") {
            return mobilityAnswer(ctx)
        }
        if q.contains("vor einem spiel") || q.contains("vor dem spiel") || q.contains("spieltag") || q.contains("tage vor") {
            return preGameAnswer(ctx)
        }
        if q.contains("seitlich") || q.contains("explosiv") || q.contains("sprung") || q.contains("schnell") {
            return exercisesAnswer(for: q.contains("sprung") ? [.sprungkraft, .explosivkraft] : [.seitlicheBeinarbeit, .explosivkraft], ctx)
        }
        if q.contains("reaktion") {
            return exercisesAnswer(for: [.reaktion], ctx)
        }
        if q.contains("regener") || q.contains("oder") && q.contains("kraft") {
            return strengthOrRecoveryAnswer(ctx)
        }
        if q.contains("woche") || q.contains("plan") {
            return "Den Wochenplan erstelle ich im Kalender über „Woche automatisch planen“. Dabei werden Spiele, Mannschaftstraining, deine Saisonphase (\(ctx.profile.seasonPhase.label)) und verfügbare Zeit berücksichtigt. Jede automatische Einheit enthält eine Begründung und kann verschoben, fixiert oder gelöscht werden."
        }
        if let ex = ctx.exercises.values.first(where: { q.contains($0.name.lowercased()) }) {
            return explain(ex)
        }
        if q.contains("heute") || q.contains("trainieren") {
            return todayAnswer(ctx)
        }
        return todayAnswer(ctx) + "\n\nTipp: Frag mich z. B. nach Mobility, Training vor dem Spiel, seitlicher Explosivkraft oder einer bestimmten Übung. Für freie Fragen kannst du in den Einstellungen den optionalen KI-Coach aktivieren."
    }

    public func todayAnswer(_ ctx: CoachContext) -> String {
        var parts: [String] = []
        let r = ctx.readiness
        if let d = ctx.daysToNextGame, d == 0 {
            return "Heute ist Spieltag. Morgens die 5-min-Spieltag-Mobility, vor dem Spiel die Aktivierung (ca. 12 min, keine statischen Dehnungen), danach Cool-down. Kein zusätzliches Training."
        }
        if let d = ctx.daysToNextGame, d == 1 {
            return "Morgen ist Spiel. Heute nur leichte Mobility (z. B. „Hüfte & Leiste (10 min)“) und ggf. kurze Reaktionsübungen. Kein Kraft- oder Sprungtraining, damit du frisch bist."
        }
        switch r.level {
        case .rot:
            parts.append("Deine Erholung ist heute niedrig\(r.score.map { " (\(Int($0))/100)" } ?? ""). Empfehlung: aktive Regeneration (lockeres Radfahren 20 min + Faszienrolle) oder die 20-min-Regenerationsroutine.")
        case .gelb:
            parts.append("Training ist möglich, aber reduziere den Umfang: 1 Satz weniger pro Übung und maximal RPE 7.")
        case .gruen:
            parts.append("Du bist gut erholt – führe das geplante Training wie vorgesehen durch.")
        case .unbekannt:
            parts.append("Ich habe heute zu wenige Daten zu deiner Erholung. Mach kurz den Check-in, dann kann ich genauer empfehlen.")
        }
        let planned = ctx.todaysEvents.filter { $0.kind != .termin }
        if planned.isEmpty {
            if r.level != .rot, let t = suggestedTemplate(ctx) {
                parts.append("Heute ist nichts geplant. Vorschlag: „\(t.name)“ (\(t.estimatedMinutes) min) – \(t.summary)")
            }
        } else {
            parts.append("Geplant: " + planned.map { $0.title == $0.kind.label ? $0.title : "\($0.title) (\($0.kind.label))" }.joined(separator: ", ") + ".")
        }
        if r.blockProgression {
            parts.append("Wegen angegebener Beschwerden: keine Gewichtssteigerung und schmerzhafte Bewegungen auslassen.")
        }
        parts.append(contentsOf: r.warnings)
        return parts.joined(separator: "\n\n")
    }

    func suggestedTemplate(_ ctx: CoachContext) -> WorkoutTemplate? {
        let recentTypes = Set(ctx.recentSessions.filter { $0.startedAt > ctx.now.addingTimeInterval(-3 * 86400) }.map(\.type))
        let id: String
        if recentTypes.contains(where: \.isStrength) {
            id = ctx.profile.hallAccess ? "reaktion" : "mobility-einheit"
        } else if ctx.profile.gymAccess {
            id = ctx.profile.seasonPhase == .wettkampfphase ? "wettkampf-kurz" : "ganzkoerper-a"
        } else {
            id = "zuhause-ohne-geraete"
        }
        return ctx.templates[id]
    }

    func mobilityAnswer(_ ctx: CoachContext) -> String {
        let soreLegs = (ctx.checkIn?.soreness ?? 0) >= 3
        let routineID: String
        var why: String
        if ctx.daysToNextGame == 0 {
            routineID = "mob-5-spieltag"; why = "Am Spieltag kurz und dynamisch."
        } else if let last = ctx.recentSessions.max(by: { $0.startedAt < $1.startedAt }),
                  ctx.now.timeIntervalSince(last.startedAt) < 30 * 3600, soreLegs {
            routineID = "mob-20-regeneration"; why = "Nach der letzten Belastung und mit Muskelkater hilft die ruhige Regenerationsroutine."
        } else if ctx.profile.mobilityLevel <= 2 || ctx.profile.goals.contains(.hueftbeweglichkeit) {
            routineID = "mob-10-huefte"; why = "Hüftbeweglichkeit ist eines deiner Ziele – die wichtigste Torhüter-Routine."
        } else {
            routineID = "mob-15-aufwaermen"; why = "Als dynamisches Aufwärmen vor deinem nächsten Training."
        }
        let hour = Calendar.keeper.component(.hour, from: ctx.now)
        if hour >= 20 && routineID != "mob-5-spieltag" {
            return "Es ist Abend – nimm die „Abendroutine (10 min)“. Ruhige Dehnungen und Atmung helfen beim Einschlafen."
        }
        let name = ctx.routines.first { $0.id == routineID }?.name ?? routineID
        return "Empfehlung: „\(name)“. \(why) Du findest sie unter Training → Mobility."
    }

    func preGameAnswer(_ ctx: CoachContext) -> String {
        """
        Zwei Tage vor dem Spiel (MD-2):
        • Wenn du Krafttraining machst: kurz (max. 30 min), wenige Sätze, schwere aber schnelle Wiederholungen mit 2–3 Wdh. Reserve – z. B. „Kraft-Erhalt Wettkampfphase“.
        • Keine neuen Übungen, keine Nordic Curls oder hohe Sprungumfänge (Muskelkater-Risiko).
        • Danach 10 min Hüft-Mobility.

        Einen Tag vor dem Spiel (MD-1): nur Mobility, Reaktion und kurze Aktivierung. Am Spieltag: Aktivierung, kein zusätzliches Training.
        """ + (ctx.daysToNextGame.map { "\n\nDein nächstes Spiel ist in \($0) Tag(en)." } ?? "")
    }

    func exercisesAnswer(for goals: [TrainingGoal], _ ctx: CoachContext) -> String {
        let available = ctx.profile.availableEquipment(at: .ueberall)
        let matches = ctx.exercises.values
            .filter { ex in goals.contains { ex.goals.contains($0) } && ex.isPossible(with: available) }
            .sorted { a, b in
                let sa = goals.filter { a.goals.contains($0) }.count, sb = goals.filter { b.goals.contains($0) }.count
                return sa == sb ? a.difficulty < b.difficulty : sa > sb
            }
            .prefix(5)
        guard !matches.isEmpty else { return "Mit deinen angegebenen Geräten habe ich keine passende Übung gefunden. Ergänze Geräte im Profil." }
        let list = matches.map { "• \($0.name) – \($0.recommendedSets) × \($0.recommendedReps): \($0.keeperBenefit)" }.joined(separator: "\n")
        return "Passende Übungen für \(goals.map(\.label).joined(separator: " & ")):\n\(list)\n\nWichtig: Explosive Übungen ausgeruht, mit voller Konzentration und langen Pausen (60–120 s). Lieber wenige perfekte Wiederholungen."
    }

    func strengthOrRecoveryAnswer(_ ctx: CoachContext) -> String {
        if let d = ctx.daysToNextGame, d <= 1 {
            return "Regenerieren. Das Spiel ist \(d == 0 ? "heute" : "morgen") – Krafttraining würde dich eher ermüden."
        }
        if ctx.readiness.blockProgression {
            return "Regenerieren bzw. nur schmerzfreies, leichtes Training. Du hast Beschwerden oder starken Muskelkater angegeben. Bei anhaltenden Schmerzen bitte ärztlich oder physiotherapeutisch abklären lassen."
        }
        switch ctx.readiness.level {
        case .gruen: return "Krafttraining. Deine Werte sprechen für eine gute Erholung\(ctx.readiness.score.map { " (\(Int($0))/100)" } ?? "")."
        case .gelb: return "Krafttraining ist möglich, aber reduziert: Hauptübungen mit 1 Satz weniger und RPE max. 7, keine Maximalversuche."
        case .rot: return "Regenerieren. Deine Erholungswerte sind niedrig – heute bringt dich Erholung weiter als zusätzliche Belastung."
        case .unbekannt: return "Dafür fehlen mir heute Daten. Mach den Check-in (30 Sekunden) – dann kann ich das besser beurteilen. Faustregel: fühlst du dich frisch und schmerzfrei → Kraft; müde, schlecht geschlafen → Mobility."
        }
    }

    func painAnswer(_ ctx: CoachContext) -> String {
        "Ich kann keine Diagnosen stellen. Bei Schmerzen gilt: schmerzhafte Bewegungen auslassen, keine Belastungssteigerung und bei starken, anhaltenden oder zunehmenden Beschwerden ärztlich oder physiotherapeutisch abklären lassen. Trage Beschwerden im Check-in ein – die App plant dann automatisch schonender."
    }

    public func explain(_ ex: Exercise) -> String {
        var s = "\(ex.name) (\(ex.category.label), Schwierigkeit \(ex.difficulty)/3)\n"
        s += ex.instructions.enumerated().map { "\($0.offset + 1). \($0.element)" }.joined(separator: "\n")
        s += "\n\nNutzen für Torhüter: \(ex.keeperBenefit)"
        if !ex.commonMistakes.isEmpty { s += "\nHäufige Fehler: \(ex.commonMistakes.joined(separator: ", "))." }
        if !ex.safetyNotes.isEmpty { s += "\nSicherheit: \(ex.safetyNotes.joined(separator: " "))" }
        return s
    }
}
