import SwiftUI
import KeeperCore

struct TodayView: View {
    @Environment(AppStore.self) private var store
    @Binding var showWorkout: Bool
    @State private var sheet: TodaySheet?

    enum TodaySheet: String, Identifiable {
        case checkIn, coach, nutrition, weight, mobility, readiness
        var id: String { rawValue }
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 16) {
                    header
                    readinessCard
                    todayPlan
                    recommendationCard
                    metricsGrid
                    progressCard
                    upcoming
                    quickStart
                    recentChanges
                }
                .padding()
            }
            .background(Color.appBackground)
            .navigationTitle("Heute")
            .refreshable { await store.syncAll() }
            .sheet(item: $sheet) { s in
                switch s {
                case .checkIn: CheckInView()
                case .coach: CoachView()
                case .nutrition: NutritionView()
                case .weight: AddWeightSheet()
                case .mobility: NavigationStack { MobilityListView() }
                case .readiness: ReadinessDetailView(result: store.readiness())
                }
            }
        }
    }

    private var header: some View {
        HStack {
            VStack(alignment: .leading, spacing: 2) {
                Text(Date().dayOnly).font(.subheadline).foregroundStyle(.secondary)
                Text(greeting).font(.title2.bold())
            }
            Spacer()
            Button { sheet = .coach } label: {
                Image(systemName: "sparkles").font(.title2).padding(10)
                    .background(Color.cardBackground, in: Circle())
            }.accessibilityLabel("Coach öffnen")
        }
    }

    private var greeting: String {
        let h = Calendar.keeper.component(.hour, from: Date())
        let name = store.profile?.name.isEmpty == false ? ", \(store.profile!.name)" : ""
        switch h {
        case 5..<11: return "Guten Morgen\(name)"
        case 11..<17: return "Hallo\(name)"
        default: return "Guten Abend\(name)"
        }
    }

    // MARK: Erholung

    private var readinessCard: some View {
        let r = store.readiness()
        return Card {
            VStack(alignment: .leading, spacing: 12) {
                HStack(spacing: 16) {
                    ReadinessRing(score: r.score, level: r.level).frame(width: 84, height: 84)
                    VStack(alignment: .leading, spacing: 4) {
                        Text("Regeneration").font(.caption).foregroundStyle(.secondary)
                        Text(r.level.label).font(.title3.bold())
                        Text(r.recommendation).font(.subheadline).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
                    }
                }
                ForEach(r.warnings, id: \.self) { w in
                    Label(w, systemImage: "exclamationmark.triangle.fill").font(.caption).foregroundStyle(.orange)
                }
                HStack {
                    if store.todaysCheckIn() == nil {
                        Button { sheet = .checkIn } label: { Label("Check-in (30 s)", systemImage: "checklist") }
                            .buttonStyle(.borderedProminent).foregroundStyle(.black)
                    } else {
                        Button { sheet = .checkIn } label: { Label("Check-in bearbeiten", systemImage: "pencil") }.buttonStyle(.bordered)
                    }
                    Spacer()
                    Button("Details") { sheet = .readiness }.font(.subheadline)
                }
            }
        }
    }

    // MARK: Plan

    private var todayPlan: some View {
        let events = store.events(on: Date())
        let r = store.readiness()
        return Card {
            VStack(alignment: .leading, spacing: 10) {
                SectionTitle(title: "Heutiger Plan", symbol: "calendar")
                if events.isEmpty {
                    Text("Heute ist nichts geplant.").foregroundStyle(.secondary)
                }
                ForEach(events) { e in
                    EventRow(event: e) { start(e) }
                    if e.source == .manuell, e.kind == .krafttraining, r.level == .rot || r.blockProgression {
                        Label("Deine Erholung ist heute eingeschränkt. Überlege, die Einheit zu verkürzen oder durch Mobility zu ersetzen.",
                              systemImage: "info.circle").font(.caption).foregroundStyle(.orange)
                    }
                }
            }
        }
    }

    private func start(_ e: CalendarEvent) {
        if let tid = e.templateID, let t = store.catalog.templates[tid] {
            _ = store.startWorkout(t, eventID: e.id)
            showWorkout = true
        } else if e.mobilityRoutineID != nil {
            sheet = .mobility
        }
    }

    private var recommendationCard: some View {
        Group {
            if let ctx = store.coachContext() {
                Card {
                    VStack(alignment: .leading, spacing: 8) {
                        HStack {
                            SectionTitle(title: "Empfehlung", symbol: "lightbulb.fill")
                            Text(CoachMessage.Origin.regelbasiert.label).font(.caption2).foregroundStyle(.secondary)
                        }
                        Text(RuleBasedCoach().todayAnswer(ctx)).font(.subheadline).fixedSize(horizontal: false, vertical: true)
                        Button("Coach fragen") { sheet = .coach }.font(.subheadline.weight(.semibold))
                    }
                }
            }
        }
    }

    // MARK: Messwerte

    private var metricsGrid: some View {
        let load = LoadCalculator.summary(sessions: store.data.sessions, until: Date())
        let loadSample = store.latest(.trainingsbelastung)
            ?? (load.acute7 > 0 ? MetricSample(type: .trainingsbelastung, value: load.acute7, date: Date(), source: .berechnet) : nil)
        return VStack(alignment: .leading, spacing: 10) {
            SectionTitle(title: "Körper & Erholung", symbol: "heart.text.square.fill")
            LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], spacing: 10) {
                MetricTile(type: .bodyBattery, sample: store.latest(.bodyBattery))
                MetricTile(type: .hrv, sample: store.latest(.hrv))
                MetricTile(type: .schlafdauer, sample: store.latest(.schlafdauer))
                MetricTile(type: .schlafqualitaet, sample: store.latest(.schlafqualitaet))
                MetricTile(type: .ruhepuls, sample: store.latest(.ruhepuls))
                MetricTile(type: .trainingsbelastung, sample: loadSample)
                MetricTile(type: .gewicht, sample: store.latest(.gewicht))
                MetricTile(type: .schritte, sample: store.latest(.schritte))
            }
            Text("Trainingsbelastung „Berechnet“ = Summe Session-RPE × Minuten der letzten 7 Tage.")
                .font(.caption2).foregroundStyle(.secondary)
        }
    }

    private var progressCard: some View {
        let p = TrainingStats.progress(events: store.data.events, on: Date())
        return Card {
            VStack(alignment: .leading, spacing: 10) {
                SectionTitle(title: "Fortschritt", symbol: "flag.checkered")
                ProgressRow(title: "Heute", done: p.todayDone, total: p.todayTotal)
                ProgressRow(title: "Diese Woche", done: p.weekDone, total: p.weekTotal)
            }
        }
    }

    private var upcoming: some View {
        let events = store.upcomingEvents(days: 7).filter { ($0.kind == .spiel || $0.kind == .mannschaftstraining || $0.kind == .torhuetertraining) && $0.start > Date() }
        return Card {
            VStack(alignment: .leading, spacing: 8) {
                SectionTitle(title: "Anstehende Trainings & Spiele", symbol: "sportscourt.fill")
                if events.isEmpty { Text("Keine Termine in den nächsten 7 Tagen.").foregroundStyle(.secondary) }
                ForEach(events.prefix(5)) { e in
                    HStack {
                        Image(systemName: e.kind.symbol).foregroundStyle(e.kind == .spiel ? .orange : Color.accentColor).frame(width: 24)
                        VStack(alignment: .leading) {
                            Text(e.title).font(.subheadline.weight(.semibold))
                            Text(e.start.dayTime).font(.caption).foregroundStyle(.secondary)
                        }
                        Spacer()
                        Text(e.start, format: .relative(presentation: .named)).font(.caption).foregroundStyle(.secondary)
                    }
                }
            }
        }
    }

    private var quickStart: some View {
        VStack(alignment: .leading, spacing: 10) {
            SectionTitle(title: "Schnellstart", symbol: "bolt.fill")
            LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible()), GridItem(.flexible())], spacing: 10) {
                QuickButton(title: "Training", symbol: "play.fill") {
                    if let e = store.events(on: Date()).first(where: { $0.templateID != nil && !$0.isCompleted }) { start(e) }
                    else { _ = store.startEmptyWorkout(); showWorkout = true }
                }
                QuickButton(title: "Mobility", symbol: "figure.flexibility") { sheet = .mobility }
                QuickButton(title: "Check-in", symbol: "checklist") { sheet = .checkIn }
                QuickButton(title: "Gewicht", symbol: "scalemass.fill") { sheet = .weight }
                QuickButton(title: "Ernährung", symbol: "fork.knife") { sheet = .nutrition }
                QuickButton(title: "Coach", symbol: "sparkles") { sheet = .coach }
            }
        }
    }

    private var recentChanges: some View {
        let changes = store.data.planChanges.filter { Calendar.keeper.isDateInToday($0.date) }.prefix(4)
        return Group {
            if !changes.isEmpty {
                Card {
                    VStack(alignment: .leading, spacing: 8) {
                        SectionTitle(title: "Automatische Planänderungen", symbol: "wand.and.stars")
                        ForEach(Array(changes)) { c in
                            HStack(alignment: .top) {
                                VStack(alignment: .leading, spacing: 2) {
                                    Text("\(c.action.label): \(c.summary)").font(.subheadline)
                                    Text(c.reason).font(.caption).foregroundStyle(.secondary)
                                }
                                Spacer()
                                Button("Rückgängig") { store.undo(c) }.font(.caption).buttonStyle(.bordered)
                            }
                        }
                    }
                }
            }
        }
    }
}

struct QuickButton: View {
    var title: String
    var symbol: String
    var action: () -> Void
    var body: some View {
        Button(action: action) {
            VStack(spacing: 6) {
                Image(systemName: symbol).font(.title3)
                Text(title).font(.caption.weight(.semibold))
            }
            .frame(maxWidth: .infinity, minHeight: 70)
            .background(Color.cardBackground, in: RoundedRectangle(cornerRadius: 14))
            .overlay(RoundedRectangle(cornerRadius: 14).stroke(Color.subtleStroke))
        }.buttonStyle(.plain)
    }
}

struct ProgressRow: View {
    var title: String
    var done: Int
    var total: Int
    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack { Text(title).font(.subheadline); Spacer(); Text("\(done)/\(total)").font(.subheadline.monospacedDigit()) }
            ProgressView(value: Double(done), total: Double(max(total, 1)))
        }
    }
}

struct ReadinessRing: View {
    var score: Double?
    var level: ReadinessLevel
    var body: some View {
        ZStack {
            Circle().stroke(Color.secondary.opacity(0.2), lineWidth: 10)
            Circle().trim(from: 0, to: (score ?? 0) / 100)
                .stroke(Color.readiness(level), style: StrokeStyle(lineWidth: 10, lineCap: .round))
                .rotationEffect(.degrees(-90))
                .animation(.easeOut(duration: 0.8), value: score)
            VStack(spacing: 0) {
                Text(score.map { "\(Int($0))" } ?? "–").font(.title2.bold()).monospacedDigit()
                Text("/100").font(.caption2).foregroundStyle(.secondary)
            }
        }
    }
}

struct EventRow: View {
    var event: CalendarEvent
    var onStart: (() -> Void)?
    var body: some View {
        HStack(spacing: 12) {
            Image(systemName: event.kind.symbol)
                .frame(width: 36, height: 36)
                .background((event.kind == .spiel ? Color.orange : Color.accentColor).opacity(0.18), in: RoundedRectangle(cornerRadius: 10))
                .foregroundStyle(event.kind == .spiel ? .orange : Color.accentColor)
            VStack(alignment: .leading, spacing: 2) {
                HStack(spacing: 4) {
                    Text(event.title).font(.subheadline.weight(.semibold)).strikethrough(event.isCompleted)
                    if event.source == .automatisch { Image(systemName: "wand.and.stars").font(.caption2).foregroundStyle(.secondary) }
                    if event.locked { Image(systemName: "lock.fill").font(.caption2).foregroundStyle(.secondary) }
                }
                Text("\(event.start.timeOnly) · \(event.durationMinutes) min · \(event.intensity.label)")
                    .font(.caption).foregroundStyle(.secondary)
            }
            Spacer()
            if event.isCompleted {
                Image(systemName: "checkmark.circle.fill").foregroundStyle(.green)
            } else if let onStart, event.templateID != nil || event.mobilityRoutineID != nil {
                Button(action: onStart) { Image(systemName: "play.fill").padding(10) }
                    .buttonStyle(.borderedProminent).foregroundStyle(.black).clipShape(Circle())
            }
        }
    }
}

struct ReadinessDetailView: View {
    var result: ReadinessResult
    @Environment(\.dismiss) private var dismiss
    var body: some View {
        NavigationStack {
            List {
                Section {
                    HStack {
                        ReadinessRing(score: result.score, level: result.level).frame(width: 70, height: 70)
                        Text(result.recommendation).font(.subheadline)
                    }
                }
                Section("Berücksichtigte Werte") {
                    if result.components.isEmpty { Text("Keine").foregroundStyle(.secondary) }
                    ForEach(result.components) { c in
                        VStack(alignment: .leading, spacing: 4) {
                            HStack { Text(c.name).font(.subheadline.weight(.semibold)); Spacer(); Text("\(Int(c.score))/100").monospacedDigit() }
                            HStack { Text(c.detail).font(.caption).foregroundStyle(.secondary); Spacer(); SourceBadge(source: c.source) }
                        }
                    }
                }
                if !result.missing.isEmpty {
                    Section {
                        ForEach(result.missing, id: \.self) { Text($0).foregroundStyle(.secondary) }
                    } header: { Text("Nicht verfügbar") } footer: { Text("Fehlende Werte werden nicht geschätzt, sondern einfach nicht berücksichtigt.") }
                }
                Section {
                    Text("Die Bewertung ist eine Trainingsorientierung aus deinen Angaben und Messwerten – keine medizinische Diagnose. Einzelne Messwerte erlauben keine sicheren Aussagen über Erkrankungen oder Verletzungen.")
                        .font(.caption).foregroundStyle(.secondary)
                }
            }
            .navigationTitle("Regeneration")
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Fertig") { dismiss() } } }
        }
    }
}

struct AddWeightSheet: View {
    @Environment(AppStore.self) private var store
    @Environment(\.dismiss) private var dismiss
    @State private var kg: Double = 0
    @State private var date = Date()
    var body: some View {
        NavigationStack {
            Form {
                Section {
                    HStack {
                        TextField("Gewicht", value: $kg, format: .number.precision(.fractionLength(0...1)))
                            .keyboardType(.decimalPad).font(.largeTitle.bold())
                        Text("kg").font(.title2).foregroundStyle(.secondary)
                    }
                    DatePicker("Zeitpunkt", selection: $date)
                } footer: { Text("Tipp: Immer morgens nach dem Aufstehen wiegen – das macht Werte vergleichbar.") }
            }
            .navigationTitle("Gewicht eintragen")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Abbrechen") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Speichern") { store.addWeight(kg, date: date); dismiss() }.disabled(kg < 30 || kg > 250)
                }
            }
            .onAppear { kg = store.latest(.gewicht)?.value ?? store.profile?.weightKg ?? 80 }
        }
    }
}
