import SwiftUI
import KeeperCore

struct TrainingHubView: View {
    @Environment(AppStore.self) private var store
    @Binding var showWorkout: Bool
    @State private var section = 0

    var body: some View {
        NavigationStack {
            VStack(spacing: 0) {
                Picker("Bereich", selection: $section) {
                    Text("Einheiten").tag(0); Text("Übungen").tag(1); Text("Mobility").tag(2); Text("Verlauf").tag(3)
                }
                .pickerStyle(.segmented).padding(.horizontal).padding(.vertical, 8)
                switch section {
                case 0: WorkoutLibraryView(showWorkout: $showWorkout)
                case 1: ExerciseLibraryView()
                case 2: MobilityListView()
                default: HistoryView()
                }
            }
            .background(Color.appBackground)
            .navigationTitle("Training")
        }
    }
}

// MARK: - Einheiten

struct WorkoutLibraryView: View {
    @Environment(AppStore.self) private var store
    @Binding var showWorkout: Bool
    @State private var filter = WorkoutFilter()
    @State private var showFilter = false
    @State private var editing: WorkoutTemplate?

    var body: some View {
        let templates = filter.apply(store.catalog.sortedTemplates, exercises: store.catalog.exercises,
                                     profile: store.profile, favorites: store.data.favoriteTemplateIDs)
        List {
            Section {
                HStack {
                    Image(systemName: "magnifyingglass").foregroundStyle(.secondary)
                    TextField("Einheit suchen", text: $filter.search)
                    Button { showFilter = true } label: {
                        Image(systemName: filter.isActive ? "line.3.horizontal.decrease.circle.fill" : "line.3.horizontal.decrease.circle")
                    }
                }
                Button { _ = store.startEmptyWorkout(); showWorkout = true } label: {
                    Label("Freies Training starten", systemImage: "play.circle")
                }
                Button { editing = newTemplate() } label: { Label("Eigene Einheit erstellen", systemImage: "plus.circle") }
            }
            Section("\(templates.count) Einheiten") {
                ForEach(templates) { t in
                    NavigationLink { WorkoutDetailView(templateID: t.id, showWorkout: $showWorkout) } label: { TemplateRow(template: t) }
                        .swipeActions(edge: .leading) {
                            Button { store.toggleFavorite(template: t.id) } label: { Label("Favorit", systemImage: "star") }.tint(.yellow)
                        }
                        .swipeActions {
                            Button { store.saveTemplate(t.duplicated()) } label: { Label("Duplizieren", systemImage: "plus.square.on.square") }
                        }
                }
            }
        }
        .sheet(isPresented: $showFilter) { WorkoutFilterSheet(filter: $filter) }
        .sheet(item: $editing) { t in WorkoutEditorView(template: t) }
    }

    private func newTemplate() -> WorkoutTemplate {
        WorkoutTemplate(id: "custom-\(UUID().uuidString)", name: "Neue Einheit", type: .eigene, summary: "", goals: [],
                        estimatedMinutes: 45, intensity: .mittel, location: .ueberall, blocks: [], isCustom: true)
    }
}

struct TemplateRow: View {
    var template: WorkoutTemplate
    var body: some View {
        HStack(spacing: 12) {
            Image(systemName: safeSymbol(template.type.symbol))
                .frame(width: 40, height: 40)
                .background(Color.accentColor.opacity(0.15), in: RoundedRectangle(cornerRadius: 10))
                .foregroundStyle(.tint)
            VStack(alignment: .leading, spacing: 3) {
                HStack(spacing: 4) {
                    Text(template.name).font(.subheadline.weight(.semibold))
                    if template.isFavorite { Image(systemName: "star.fill").font(.caption2).foregroundStyle(.yellow) }
                    if template.isCustom { Text("Eigene").font(.caption2).padding(.horizontal, 4).background(Color.secondary.opacity(0.2), in: Capsule()) }
                }
                Text("\(template.estimatedMinutes) min · \(template.intensity.label) · \(template.location.label)")
                    .font(.caption).foregroundStyle(.secondary)
                Text(template.goals.prefix(3).map(\.label).joined(separator: ", ")).font(.caption2).foregroundStyle(.tertiary)
            }
        }
    }
}

struct WorkoutFilterSheet: View {
    @Binding var filter: WorkoutFilter
    @Environment(\.dismiss) private var dismiss
    var body: some View {
        NavigationStack {
            Form {
                Picker("Maximale Dauer", selection: $filter.maxMinutes) {
                    Text("Beliebig").tag(Int?.none)
                    ForEach([15, 20, 30, 45, 60], id: \.self) { Text("≤ \($0) min").tag(Int?.some($0)) }
                }
                Picker("Intensität", selection: $filter.intensity) {
                    Text("Beliebig").tag(Intensity?.none)
                    ForEach(Intensity.allCases) { Text($0.label).tag(Intensity?.some($0)) }
                }
                Picker("Trainingsziel", selection: $filter.goal) {
                    Text("Beliebig").tag(TrainingGoal?.none)
                    ForEach(TrainingGoal.allCases) { Text($0.label).tag(TrainingGoal?.some($0)) }
                }
                Picker("Muskelgruppe", selection: $filter.muscle) {
                    Text("Beliebig").tag(MuscleGroup?.none)
                    ForEach(MuscleGroup.allCases) { Text($0.label).tag(MuscleGroup?.some($0)) }
                }
                Picker("Trainingsort", selection: $filter.location) {
                    Text("Beliebig").tag(TrainingLocation?.none)
                    ForEach(TrainingLocation.allCases) { Text($0.label).tag(TrainingLocation?.some($0)) }
                }
                Picker("Typ", selection: $filter.type) {
                    Text("Beliebig").tag(WorkoutType?.none)
                    ForEach(WorkoutType.allCases) { Text($0.label).tag(WorkoutType?.some($0)) }
                }
                Toggle("Nur mit meinen Geräten möglich", isOn: $filter.onlyAvailableEquipment)
                Toggle("Nur Favoriten", isOn: $filter.onlyFavorites)
                Button("Filter zurücksetzen", role: .destructive) { let s = filter.search; filter = WorkoutFilter(); filter.search = s }
            }
            .navigationTitle("Filter")
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Fertig") { dismiss() } } }
        }
        .presentationDetents([.medium, .large])
    }
}

struct WorkoutDetailView: View {
    @Environment(AppStore.self) private var store
    var templateID: String
    @Binding var showWorkout: Bool
    @State private var editing: WorkoutTemplate?
    @State private var garminMessage: String?

    var body: some View {
        if let t = store.catalog.templates[templateID] {
            List {
                Section {
                    Text(t.summary).font(.subheadline)
                    LabeledContent("Dauer", value: "\(t.estimatedMinutes) min")
                    LabeledContent("Intensität", value: t.intensity.label)
                    LabeledContent("Ort", value: t.location.label)
                    LabeledContent("Ziele", value: t.goals.map(\.label).joined(separator: ", "))
                    LabeledContent("Geeignet für", value: t.phases.map(\.label).joined(separator: ", "))
                }
                ForEach(t.blocks) { block in
                    Section(block.kind == .einzeln ? (block.title.isEmpty ? "Übung" : block.title)
                            : "\(block.title.isEmpty ? block.kind.label : block.title) · \(block.rounds) Runden · \(block.restAfterRoundSeconds) s Pause") {
                        ForEach(block.items) { item in
                            if let ex = store.catalog.exercises[item.exerciseID] {
                                NavigationLink { ExerciseDetailView(exerciseID: ex.id) } label: {
                                    HStack {
                                        ExerciseIllustration(exercise: ex, size: 40)
                                        VStack(alignment: .leading) {
                                            Text(ex.name).font(.subheadline.weight(.semibold))
                                            Text(itemSummary(item, block: block)).font(.caption).foregroundStyle(.secondary)
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
                Section {
                    Button("Bearbeiten", systemImage: "pencil") { editing = t }
                    Button("Duplizieren", systemImage: "plus.square.on.square") { store.saveTemplate(t.duplicated()) }
                    Button(t.isFavorite ? "Aus Favoriten entfernen" : "Zu Favoriten", systemImage: t.isFavorite ? "star.slash" : "star") {
                        store.toggleFavorite(template: t.id)
                    }
                    if !store.data.settings.garminRelayURL.isEmpty {
                        Button("An Garmin Connect senden", systemImage: "applewatch") {
                            Task {
                                do {
                                    try await store.garmin.sendWorkout(t, exercises: store.catalog.exercises,
                                                                       relayURL: store.data.settings.garminRelayURL, scheduledDate: nil)
                                    garminMessage = "Einheit an Garmin Connect übertragen."
                                } catch { garminMessage = error.localizedDescription }
                            }
                        }
                    }
                    if !t.isCustom && store.data.customTemplates.contains(where: { $0.id == t.id }) {
                        Button("Original wiederherstellen", systemImage: "arrow.uturn.backward") { store.resetTemplate(t.id) }
                    }
                    Button(t.isCustom ? "Löschen" : "Ausblenden", systemImage: "trash", role: .destructive) { store.deleteTemplate(t) }
                }
            }
            .navigationTitle(t.name)
            .safeAreaInset(edge: .bottom) {
                BigButton(title: "Training starten", symbol: "play.fill") {
                    _ = store.startWorkout(t)
                    showWorkout = true
                }
                .padding()
                .background(.ultraThinMaterial)
            }
            .sheet(item: $editing) { WorkoutEditorView(template: $0) }
            .alert("Garmin", isPresented: Binding(get: { garminMessage != nil }, set: { if !$0 { garminMessage = nil } })) {
                Button("OK") {}
            } message: { Text(garminMessage ?? "") }
        } else {
            ContentUnavailableView("Einheit nicht gefunden", systemImage: "questionmark")
        }
    }

    private func itemSummary(_ item: WorkoutItem, block: WorkoutBlock) -> String {
        let sets = block.kind == .einzeln ? item.sets : block.rounds
        var parts = ["\(sets) × \(item.reps)"]
        if item.warmupSets > 0 { parts.append("+\(item.warmupSets) Aufwärmsätze") }
        if let rpe = item.targetRPE { parts.append("RPE \(String(format: "%g", locale: .keeper, rpe))") }
        if block.kind == .einzeln { parts.append("\(item.restSeconds) s Pause") }
        if !item.notes.isEmpty { parts.append(item.notes) }
        return parts.joined(separator: " · ")
    }
}

// MARK: - Editor

struct WorkoutEditorView: View {
    @Environment(AppStore.self) private var store
    @Environment(\.dismiss) private var dismiss
    @State var template: WorkoutTemplate
    @State private var pickingForBlock: UUID?
    @State private var showPicker = false

    var body: some View {
        NavigationStack {
            Form {
                Section("Allgemein") {
                    TextField("Name", text: $template.name)
                    TextField("Beschreibung", text: $template.summary, axis: .vertical)
                    Picker("Typ", selection: $template.type) { ForEach(WorkoutType.allCases) { Text($0.label).tag($0) } }
                    Picker("Intensität", selection: $template.intensity) { ForEach(Intensity.allCases) { Text($0.label).tag($0) } }
                    Picker("Ort", selection: $template.location) { ForEach(TrainingLocation.allCases) { Text($0.label).tag($0) } }
                    Stepper("Dauer: \(template.estimatedMinutes) min", value: $template.estimatedMinutes, in: 5...180, step: 5)
                }
                ForEach($template.blocks) { $block in
                    Section {
                        Picker("Art", selection: $block.kind) { ForEach(BlockKind.allCases) { Text($0.label).tag($0) } }
                        TextField("Titel (optional)", text: $block.title)
                        if block.kind != .einzeln {
                            Stepper("Runden: \(block.rounds)", value: $block.rounds, in: 1...10)
                            Stepper("Pause nach Runde: \(block.restAfterRoundSeconds) s", value: $block.restAfterRoundSeconds, in: 0...300, step: 15)
                        }
                        ForEach($block.items) { $item in
                            ItemEditor(item: $item, kind: block.kind, exercise: store.catalog.exercises[item.exerciseID])
                        }
                        .onDelete { block.items.remove(atOffsets: $0) }
                        .onMove { block.items.move(fromOffsets: $0, toOffset: $1) }
                        Button("Übung hinzufügen", systemImage: "plus") { pickingForBlock = block.id; showPicker = true }
                        Button("Block entfernen", role: .destructive) { template.blocks.removeAll { $0.id == block.id } }
                    } header: { Text(block.title.isEmpty ? block.kind.label : block.title) }
                }
                Section {
                    Button("Block hinzufügen", systemImage: "rectangle.stack.badge.plus") {
                        template.blocks.append(WorkoutBlock(items: []))
                    }
                }
                Section("Ziele") {
                    ForEach(TrainingGoal.allCases) { g in
                        Toggle(g.label, isOn: Binding(get: { template.goals.contains(g) },
                                                      set: { if $0 { template.goals.append(g) } else { template.goals.removeAll { $0 == g } } }))
                    }
                }
            }
            .navigationTitle("Einheit bearbeiten")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Abbrechen") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Speichern") { store.saveTemplate(template); dismiss() }.disabled(template.name.isEmpty)
                }
                ToolbarItem(placement: .bottomBar) { EditButton() }
            }
            .sheet(isPresented: $showPicker) {
                ExercisePicker { ex in
                    if let id = pickingForBlock, let i = template.blocks.firstIndex(where: { $0.id == id }) {
                        template.blocks[i].items.append(WorkoutItem(exerciseID: ex.id, sets: ex.recommendedSets, reps: ex.recommendedReps,
                                                                    durationSeconds: ex.defaultDurationSeconds, restSeconds: ex.defaultRestSeconds))
                    }
                }
            }
        }
    }
}

struct ItemEditor: View {
    @Binding var item: WorkoutItem
    var kind: BlockKind
    var exercise: Exercise?
    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(exercise?.name ?? item.exerciseID).font(.subheadline.weight(.semibold))
            if kind == .einzeln { Stepper("Sätze: \(item.sets)", value: $item.sets, in: 1...10) }
            HStack { Text("Wdh./Dauer"); TextField("z. B. 8–10", text: $item.reps).multilineTextAlignment(.trailing) }
            if kind == .einzeln {
                Stepper("Aufwärmsätze: \(item.warmupSets)", value: $item.warmupSets, in: 0...4)
                Stepper("Pause: \(item.restSeconds) s", value: $item.restSeconds, in: 0...300, step: 15)
            }
            Stepper("Ziel-RPE: \(item.targetRPE.map { String(format: "%g", locale: .keeper, $0) } ?? "–")",
                    value: Binding(get: { item.targetRPE ?? 7 }, set: { item.targetRPE = $0 }), in: 5...10, step: 0.5)
            TextField("Notiz", text: $item.notes)
        }
    }
}

struct ExercisePicker: View {
    @Environment(AppStore.self) private var store
    @Environment(\.dismiss) private var dismiss
    var onPick: (Exercise) -> Void
    @State private var search = ""
    var body: some View {
        NavigationStack {
            List(store.catalog.sortedExercises.filter { search.isEmpty || $0.name.localizedCaseInsensitiveContains(search) }) { ex in
                Button { onPick(ex); dismiss() } label: {
                    HStack { ExerciseIllustration(exercise: ex, size: 36); Text(ex.name).foregroundStyle(.primary) }
                }
            }
            .searchable(text: $search)
            .navigationTitle("Übung wählen")
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Abbrechen") { dismiss() } } }
        }
    }
}

// MARK: - Verlauf

struct HistoryView: View {
    @Environment(AppStore.self) private var store
    var body: some View {
        List {
            if store.completedSessions.isEmpty {
                ContentUnavailableView("Noch keine Trainings", systemImage: "clock", description: Text("Abgeschlossene Einheiten erscheinen hier."))
            }
            ForEach(store.completedSessions) { s in
                NavigationLink { SessionDetailView(session: s) } label: {
                    VStack(alignment: .leading, spacing: 3) {
                        Text(s.name).font(.subheadline.weight(.semibold))
                        Text("\(s.startedAt.dayTime) · \(Int(s.durationMinutes)) min · \(s.completedSetCount) Sätze · \(Int(s.totalVolume)) kg Volumen")
                            .font(.caption).foregroundStyle(.secondary)
                    }
                }
            }
            .onDelete { idx in
                let ids = idx.map { store.completedSessions[$0].id }
                store.update { $0.sessions.removeAll { ids.contains($0.id) } }
            }
        }
    }
}

struct SessionDetailView: View {
    @Environment(AppStore.self) private var store
    var session: WorkoutSession
    var body: some View {
        let comparisons = SessionComparison.compare(session, with: store.data.sessions)
        List {
            Section {
                LabeledContent("Datum", value: session.startedAt.dayTime)
                LabeledContent("Dauer", value: "\(Int(session.durationMinutes)) min")
                LabeledContent("Session-RPE", value: session.sessionRPE.map { String(format: "%g", locale: .keeper, $0) } ?? "–")
                LabeledContent("Belastung", value: session.load.map { "\(Int($0))" } ?? "–")
                LabeledContent("Volumen", value: "\(Int(session.totalVolume)) kg")
            }
            ForEach(session.exercises) { log in
                Section(store.catalog.exercises[log.exerciseID]?.name ?? log.exerciseID) {
                    ForEach(Array(log.sets.enumerated()), id: \.element.id) { i, set in
                        HStack {
                            Text("\(set.type.short.isEmpty ? "\(i + 1)" : set.type.short)").frame(width: 24).foregroundStyle(.secondary)
                            if let w = set.weightKg { Text(formatKg(w)) }
                            if let r = set.reps { Text("× \(r)") }
                            if let d = set.durationSeconds, set.reps == nil { Text("\(d) s") }
                            Spacer()
                            if let rpe = set.rpe { Text("RPE \(String(format: "%g", locale: .keeper, rpe))").font(.caption).foregroundStyle(.secondary) }
                        }
                    }
                    if let c = comparisons.first(where: { $0.exerciseID == log.exerciseID }), let pct = c.volumeChangePercent {
                        Label("Volumen \(String(format: "%+.0f", locale: .keeper, pct)) % ggü. letzter Einheit", systemImage: pct >= 0 ? "arrow.up.right" : "arrow.down.right")
                            .font(.caption).foregroundStyle(pct >= 0 ? .green : .orange)
                    }
                }
            }
            if !session.notes.isEmpty { Section("Notizen") { Text(session.notes) } }
        }
        .navigationTitle(session.name)
    }
}
