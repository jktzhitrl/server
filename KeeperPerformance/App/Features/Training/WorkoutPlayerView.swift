import SwiftUI
import AudioToolbox
import UIKit
import KeeperCore

/// Geführter Trainingsmodus: Schritt für Schritt durch alle Sätze, mit Pausentimer, RPE/RIR,
/// Progressionsvorschlägen, Alternativübungen, Pause/Fortsetzen und Abschluss.
struct WorkoutPlayerView: View {
    @Environment(AppStore.self) private var store
    @Environment(\.dismiss) private var dismiss
    let sessionID: UUID

    @State private var session: WorkoutSession?
    @State private var stepIndex = 0
    @State private var restEndsAt: Date?
    @State private var restTotal = 0
    @State private var timedRunningSince: Date?
    @State private var timedElapsedBefore: TimeInterval = 0
    @State private var showOverview = false
    @State private var showFinish = false
    @State private var showAddExercise = false
    @State private var newRecords: [PersonalRecord]?
    @State private var confirmCancel = false

    struct Step: Hashable {
        var log: Int
        var set: Int
        var rest: Int
        var blockLabel: String?
    }

    var body: some View {
        NavigationStack {
            Group {
                if let records = newRecords {
                    FinishedView(records: records, exercises: store.catalog.exercises) { dismiss() }
                } else if let s = session {
                    content(s)
                } else {
                    ProgressView()
                }
            }
            .background(Color.appBackground)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button { dismiss() } label: { Image(systemName: "chevron.down") }.accessibilityLabel("Minimieren")
                }
                ToolbarItem(placement: .principal) {
                    if let s = session {
                        TimelineView(.periodic(from: .now, by: 1)) { _ in
                            VStack(spacing: 0) {
                                Text(s.name).font(.subheadline.weight(.semibold)).lineLimit(1)
                                Text(formatDuration(Int(s.activeSeconds()))).font(.caption.monospacedDigit()).foregroundStyle(.secondary)
                            }
                        }
                    }
                }
                ToolbarItem(placement: .primaryAction) {
                    Menu {
                        Button("Übersicht", systemImage: "list.bullet") { showOverview = true }
                        Button("Übung hinzufügen", systemImage: "plus") { showAddExercise = true }
                        Button("Training abbrechen", systemImage: "xmark", role: .destructive) { confirmCancel = true }
                    } label: { Image(systemName: "ellipsis.circle") }
                }
            }
            .navigationBarTitleDisplayMode(.inline)
        }
        .onAppear(perform: load)
        .sheet(isPresented: $showOverview) { overview }
        .sheet(isPresented: $showFinish) { FinishSheet { rpe, notes in finish(rpe: rpe, notes: notes) } }
        .sheet(isPresented: $showAddExercise) {
            ExercisePicker { ex in
                mutate { s in
                    let sets = (0..<ex.recommendedSets).map { _ in
                        SetLog(reps: RepRange.parse(ex.recommendedReps)?.upperBound, durationSeconds: ex.defaultDurationSeconds)
                    }
                    s.exercises.append(ExerciseLog(exerciseID: ex.id, sets: sets))
                }
            }
        }
        .confirmationDialog("Training wirklich abbrechen? Die Einheit wird nicht gespeichert.", isPresented: $confirmCancel, titleVisibility: .visible) {
            Button("Abbrechen und verwerfen", role: .destructive) {
                if let s = session { store.cancelSession(s) }
                LiveActivityManager.end()
                dismiss()
            }
        }
    }

    // MARK: Inhalt

    @ViewBuilder
    private func content(_ s: WorkoutSession) -> some View {
        let steps = buildSteps(s)
        if steps.isEmpty {
            VStack(spacing: 16) {
                ContentUnavailableView("Noch keine Übungen", systemImage: "dumbbell", description: Text("Füge eine Übung hinzu, um zu starten."))
                BigButton(title: "Übung hinzufügen", symbol: "plus") { showAddExercise = true }
                BigButton(title: "Training beenden", symbol: "flag.checkered", prominent: false) { showFinish = true }
            }.padding()
        } else {
            let idx = min(stepIndex, steps.count - 1)
            let step = steps[idx]
            let log = s.exercises[step.log]
            let ex = store.catalog.exercises[log.exerciseID]
            ScrollView {
                VStack(spacing: 16) {
                    if s.status == .pausiert { pausedBanner }
                    ProgressView(value: Double(steps.filter { s.exercises[$0.log].sets[$0.set].completed }.count), total: Double(steps.count))
                    if let ex { exerciseHeader(ex, log: log, step: step, steps: steps) }
                    if let restEndsAt { RestTimerCard(endsAt: restEndsAt, total: restTotal, onAdd: { self.restEndsAt = restEndsAt.addingTimeInterval(15); restTotal += 15 },
                                                      onSkip: { self.restEndsAt = nil; updateLiveActivity() }, onFinished: restFinished) }
                    if let ex { setEditor(ex, step: step) }
                    navigation(steps: steps, idx: idx)
                }
                .padding()
            }
            .safeAreaInset(edge: .bottom) {
                HStack(spacing: 12) {
                    BigButton(title: s.status == .pausiert ? "Fortsetzen" : "Pause", symbol: s.status == .pausiert ? "play.fill" : "pause.fill",
                              prominent: false) { togglePause() }
                        .frame(maxWidth: 150)
                    BigButton(title: "Satz fertig", symbol: "checkmark") { completeSet(step, steps: steps) }
                        .disabled(s.status == .pausiert)
                }
                .padding().background(.ultraThinMaterial)
            }
        }
    }

    private var pausedBanner: some View {
        Label("Training pausiert – die Pausenzeit zählt nicht zur Trainingsdauer.", systemImage: "pause.circle.fill")
            .font(.subheadline).foregroundStyle(.orange).frame(maxWidth: .infinity, alignment: .leading)
    }

    private func exerciseHeader(_ ex: Exercise, log: ExerciseLog, step: Step, steps: [Step]) -> some View {
        let workSets = log.sets.filter { $0.type != .aufwaermen }.count
        let set = log.sets[step.set]
        let workIndex = log.sets.prefix(step.set + 1).filter { $0.type != .aufwaermen }.count
        let r = store.readiness()
        let suggestion = ProgressionEngine().suggest(for: ex, plannedReps: plannedReps(for: log) ?? ex.recommendedReps,
                                                     history: store.data.sessions.filter { $0.id != sessionID },
                                                     blockProgression: r.blockProgression, readiness: r.level)
        let last = ProgressionEngine().lastLog(of: ex.id, in: store.data.sessions.filter { $0.id != sessionID })
        return Card {
            VStack(alignment: .leading, spacing: 10) {
                if let label = step.blockLabel { Text(label).font(.caption.weight(.semibold)).foregroundStyle(.tint) }
                HStack(spacing: 12) {
                    ExerciseIllustration(exercise: ex, size: 64)
                    VStack(alignment: .leading, spacing: 4) {
                        Text(ex.name).font(.title3.bold())
                        Text(set.type == .aufwaermen ? "Aufwärmsatz" : "Satz \(workIndex) von \(workSets)\(ex.perSide ? " · pro Seite" : "")")
                            .font(.subheadline).foregroundStyle(.secondary)
                    }
                    Spacer()
                    Menu {
                        ForEach(store.catalog.alternatives(for: ex, available: store.profile?.availableEquipment(at: .ueberall))) { alt in
                            Button(alt.name) { substitute(step.log, with: alt) }
                        }
                    } label: { Image(systemName: "arrow.triangle.swap").font(.title3) }
                        .accessibilityLabel("Alternativübung wählen")
                }
                if let last, let best = last.workSets.first {
                    Text("Letztes Mal: \(last.workSets.count) × \(best.reps.map(String.init) ?? "–")\(best.weightKg.map { " @ \(formatKg($0))" } ?? "")")
                        .font(.caption).foregroundStyle(.secondary)
                }
                Label(suggestion.reason, systemImage: suggestion.kind == .steigern ? "arrow.up.circle.fill" : "info.circle")
                    .font(.caption).foregroundStyle(suggestion.kind == .steigern ? Color.green : Color.secondary)
                DisclosureGroup("Ausführung") {
                    VStack(alignment: .leading, spacing: 4) {
                        ForEach(Array(ex.instructions.enumerated()), id: \.offset) { i, t in Text("\(i + 1). \(t)").font(.caption) }
                        if !ex.safetyNotes.isEmpty { Text(ex.safetyNotes.joined(separator: " ")).font(.caption).foregroundStyle(.orange) }
                    }
                }.font(.subheadline)
            }
        }
    }

    @ViewBuilder
    private func setEditor(_ ex: Exercise, step: Step) -> some View {
        let set = session!.exercises[step.log].sets[step.set]
        Card {
            VStack(spacing: 14) {
                if ex.measure == .zeit {
                    timedControl(target: set.durationSeconds ?? ex.defaultDurationSeconds ?? 30, perSide: ex.perSide)
                } else {
                    if ex.measure == .gewichtWiederholungen {
                        ValueStepper(title: "Gewicht", value: Binding(get: { set.weightKg ?? 0 },
                                                                      set: { v in mutateSet(step) { $0.weightKg = max(0, v) } }),
                                     step: ex.weightIncrementKg, unit: "kg")
                    }
                    ValueStepper(title: ex.measure == .distanz ? "Meter" : "Wiederholungen",
                                 value: Binding(get: { Double(set.reps ?? 0) }, set: { v in mutateSet(step) { $0.reps = max(0, Int(v)) } }),
                                 step: 1, unit: "")
                }
                if set.type != .aufwaermen {
                    HStack {
                        Text("RPE").font(.subheadline.weight(.semibold))
                        Picker("RPE", selection: Binding(get: { set.rpe ?? 0 }, set: { v in mutateSet(step) { $0.rpe = v == 0 ? nil : v; $0.rir = v == 0 ? nil : max(0, Int(10 - v)) } })) {
                            Text("–").tag(0.0)
                            ForEach([6.0, 6.5, 7.0, 7.5, 8.0, 8.5, 9.0, 9.5, 10.0], id: \.self) { Text(String(format: "%g", locale: .keeper, $0)).tag($0) }
                        }.pickerStyle(.menu)
                        Spacer()
                        Text("RIR \(set.rir.map(String.init) ?? "–")").font(.subheadline).foregroundStyle(.secondary)
                    }
                    Text("RPE 10 = Maximum, RPE 8 ≈ 2 Wiederholungen in Reserve (RIR).").font(.caption2).foregroundStyle(.secondary)
                }
                HStack {
                    Button("Satz hinzufügen", systemImage: "plus") {
                        mutate { s in
                            var copy = s.exercises[step.log].sets[step.set]
                            copy.id = UUID(); copy.completed = false; copy.completedAt = nil; copy.type = .arbeit
                            s.exercises[step.log].sets.append(copy)
                        }
                    }
                    Spacer()
                    Button("Satz entfernen", systemImage: "minus", role: .destructive) {
                        mutate { s in
                            if s.exercises[step.log].sets.count > 1 { s.exercises[step.log].sets.remove(at: step.set) }
                        }
                    }
                }.font(.caption)
            }
        }
    }

    private func timedControl(target: Int, perSide: Bool) -> some View {
        TimelineView(.periodic(from: .now, by: 0.5)) { _ in
            let elapsed = timedElapsedBefore + (timedRunningSince.map { Date().timeIntervalSince($0) } ?? 0)
            let remaining = max(0, Double(target) - elapsed)
            VStack(spacing: 10) {
                Text(formatDuration(Int(remaining.rounded(.up)))).font(.system(size: 64, weight: .bold, design: .rounded)).monospacedDigit()
                if perSide && remaining <= Double(target) / 2 && remaining > 0 && target >= 20 {
                    Text("Seite wechseln, wenn beide Seiten in einem Durchgang").font(.caption).foregroundStyle(.secondary)
                }
                HStack {
                    Button(timedRunningSince == nil ? "Start" : "Stopp") {
                        if let since = timedRunningSince { timedElapsedBefore += Date().timeIntervalSince(since); timedRunningSince = nil }
                        else { timedRunningSince = Date() }
                    }.buttonStyle(.borderedProminent).foregroundStyle(.black)
                    Button("Zurücksetzen") { timedRunningSince = nil; timedElapsedBefore = 0 }.buttonStyle(.bordered)
                }
                .onChange(of: remaining <= 0) { _, done in if done && timedRunningSince != nil { signal() } }
            }
        }
    }

    private func navigation(steps: [Step], idx: Int) -> some View {
        HStack {
            Button { stepIndex = max(0, idx - 1) } label: { Label("Zurück", systemImage: "chevron.left") }.disabled(idx == 0)
            Spacer()
            Text("Schritt \(idx + 1)/\(steps.count)").font(.caption).foregroundStyle(.secondary)
            Spacer()
            if idx < steps.count - 1 {
                Button { stepIndex = idx + 1 } label: { Label("Weiter", systemImage: "chevron.right") }
            } else {
                Button { showFinish = true } label: { Label("Beenden", systemImage: "flag.checkered") }
            }
        }
        .buttonStyle(.bordered)
    }

    private var overview: some View {
        NavigationStack {
            List {
                if let s = session {
                    let steps = buildSteps(s)
                    ForEach(Array(s.exercises.enumerated()), id: \.element.id) { li, log in
                        Section(store.catalog.exercises[log.exerciseID]?.name ?? log.exerciseID) {
                            ForEach(Array(log.sets.enumerated()), id: \.element.id) { si, set in
                                Button {
                                    if let i = steps.firstIndex(where: { $0.log == li && $0.set == si }) { stepIndex = i }
                                    showOverview = false
                                } label: {
                                    HStack {
                                        Image(systemName: set.completed ? "checkmark.circle.fill" : "circle").foregroundStyle(set.completed ? .green : .secondary)
                                        Text(set.type == .aufwaermen ? "Aufwärmen" : "Satz")
                                        Spacer()
                                        Text([set.weightKg.map { formatKg($0) }, set.reps.map { "× \($0)" }, set.durationSeconds.map { "\($0) s" }]
                                            .compactMap { $0 }.joined(separator: " ")).foregroundStyle(.secondary)
                                    }
                                }.foregroundStyle(.primary)
                            }
                        }
                    }
                    Section { Button("Training beenden", systemImage: "flag.checkered") { showOverview = false; showFinish = true } }
                }
            }
            .navigationTitle("Übersicht")
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Fertig") { showOverview = false } } }
        }
    }

    // MARK: Logik

    private func load() {
        guard session == nil, let s = store.session(sessionID) else { return }
        session = s
        let steps = buildSteps(s)
        stepIndex = steps.firstIndex { !s.exercises[$0.log].sets[$0.set].completed } ?? max(0, steps.count - 1)
        if let first = steps.first, let ex = store.catalog.exercises[s.exercises[first.log].exerciseID] {
            LiveActivityManager.start(workout: s.name, exercise: ex.name, setInfo: "Los geht's")
        }
    }

    private func plannedReps(for log: ExerciseLog) -> String? {
        guard let tid = session?.templateID, let t = store.catalog.templates[tid] else { return nil }
        return t.allItems.first { $0.exerciseID == (log.substitutedFromID ?? log.exerciseID) }?.reps
    }

    /// Ablauf: Einzelübungen Satz für Satz; Supersätze/Zirkel rundenweise abwechselnd.
    private func buildSteps(_ s: WorkoutSession) -> [Step] {
        let template = s.templateID.flatMap { store.catalog.templates[$0] }
        var steps: [Step] = []
        var handled = Set<Int>()
        for (i, log) in s.exercises.enumerated() where !handled.contains(i) {
            let block = template?.blocks.first { $0.id == log.blockID }
            if let block, block.kind != .einzeln {
                let members = s.exercises.indices.filter { s.exercises[$0].blockID == block.id }
                members.forEach { handled.insert($0) }
                let maxSets = members.map { s.exercises[$0].sets.count }.max() ?? 0
                for round in 0..<maxSets {
                    for (mi, m) in members.enumerated() where round < s.exercises[m].sets.count {
                        let isLast = mi == members.count - 1
                        steps.append(Step(log: m, set: round, rest: isLast ? block.restAfterRoundSeconds : 15,
                                          blockLabel: "\(block.kind.label)\(block.title.isEmpty ? "" : " · \(block.title)") – Runde \(round + 1)/\(maxSets)"))
                    }
                }
            } else {
                handled.insert(i)
                let item = template?.allItems.first { $0.exerciseID == (log.substitutedFromID ?? log.exerciseID) }
                let rest = item?.restSeconds ?? store.catalog.exercises[log.exerciseID]?.defaultRestSeconds ?? 90
                for si in log.sets.indices {
                    let warm = log.sets[si].type == .aufwaermen
                    steps.append(Step(log: i, set: si, rest: warm ? 60 : rest, blockLabel: block?.title.isEmpty == false ? block?.title : nil))
                }
            }
        }
        return steps
    }

    private func mutate(_ change: (inout WorkoutSession) -> Void) {
        guard var s = session else { return }
        change(&s)
        session = s
        store.updateSession(s)
    }

    private func mutateSet(_ step: Step, _ change: (inout SetLog) -> Void) {
        mutate { s in
            guard s.exercises.indices.contains(step.log), s.exercises[step.log].sets.indices.contains(step.set) else { return }
            change(&s.exercises[step.log].sets[step.set])
        }
    }

    private func completeSet(_ step: Step, steps: [Step]) {
        let ex = session.flatMap { store.catalog.exercises[$0.exercises[step.log].exerciseID] }
        mutateSet(step) { set in
            set.completed = true
            set.completedAt = Date()
            if ex?.measure == .zeit {
                let elapsed = timedElapsedBefore + (timedRunningSince.map { Date().timeIntervalSince($0) } ?? 0)
                if elapsed > 1 { set.durationSeconds = Int(elapsed.rounded()) }
            }
        }
        timedRunningSince = nil
        timedElapsedBefore = 0
        UIImpactFeedbackGenerator(style: .medium).impactOccurred()
        let idx = steps.firstIndex(of: step) ?? stepIndex
        if idx >= steps.count - 1 {
            restEndsAt = nil
            showFinish = true
            return
        }
        stepIndex = idx + 1
        if store.data.settings.autoStartRestTimer && step.rest > 0 {
            restTotal = step.rest
            restEndsAt = Date().addingTimeInterval(Double(step.rest))
        }
        updateLiveActivity()
    }

    private func restFinished() {
        restEndsAt = nil
        signal()
        updateLiveActivity()
    }

    private func signal() {
        if store.data.settings.restTimerHaptics { UINotificationFeedbackGenerator().notificationOccurred(.success) }
        if store.data.settings.restTimerSound { AudioServicesPlaySystemSound(1057) }
    }

    private func togglePause() {
        mutate { s in if s.status == .pausiert { s.resume() } else { s.pause() } }
        if session?.status == .pausiert { restEndsAt = nil; timedRunningSince = nil }
        updateLiveActivity()
    }

    private func substitute(_ logIndex: Int, with alt: Exercise) {
        mutate { s in
            let old = s.exercises[logIndex].exerciseID
            if s.exercises[logIndex].substitutedFromID == nil { s.exercises[logIndex].substitutedFromID = old }
            s.exercises[logIndex].exerciseID = alt.id
            if alt.measure == .zeit {
                for i in s.exercises[logIndex].sets.indices where !s.exercises[logIndex].sets[i].completed {
                    s.exercises[logIndex].sets[i].reps = nil
                    s.exercises[logIndex].sets[i].weightKg = nil
                    s.exercises[logIndex].sets[i].durationSeconds = alt.defaultDurationSeconds ?? 30
                }
            }
        }
    }

    private func updateLiveActivity() {
        guard let s = session else { return }
        let steps = buildSteps(s)
        guard !steps.isEmpty else { return }
        let step = steps[min(stepIndex, steps.count - 1)]
        let name = store.catalog.exercises[s.exercises[step.log].exerciseID]?.name ?? ""
        LiveActivityManager.update(exercise: name, setInfo: "Schritt \(min(stepIndex, steps.count - 1) + 1)/\(steps.count)",
                                   restEndsAt: restEndsAt, paused: s.status == .pausiert)
    }

    private func finish(rpe: Double?, notes: String) {
        guard var s = session else { return }
        s.notes = notes
        let records = store.finishSession(s, rpe: rpe)
        LiveActivityManager.end()
        newRecords = records
    }
}

// MARK: - Teilansichten

struct ValueStepper: View {
    var title: String
    @Binding var value: Double
    var step: Double
    var unit: String
    var body: some View {
        VStack(spacing: 6) {
            Text(title).font(.caption).foregroundStyle(.secondary)
            HStack(spacing: 16) {
                Button { value = max(0, value - step) } label: { Image(systemName: "minus").font(.title2.bold()).frame(width: 60, height: 56) }
                    .buttonStyle(.bordered).clipShape(RoundedRectangle(cornerRadius: 14))
                TextField("0", value: $value, format: .number.precision(.fractionLength(0...2)))
                    .font(.system(size: 40, weight: .bold, design: .rounded)).monospacedDigit()
                    .multilineTextAlignment(.center).keyboardType(.decimalPad).frame(minWidth: 90)
                if !unit.isEmpty { Text(unit).foregroundStyle(.secondary) }
                Button { value += step } label: { Image(systemName: "plus").font(.title2.bold()).frame(width: 60, height: 56) }
                    .buttonStyle(.bordered).clipShape(RoundedRectangle(cornerRadius: 14))
            }
        }
    }
}

struct RestTimerCard: View {
    var endsAt: Date
    var total: Int
    var onAdd: () -> Void
    var onSkip: () -> Void
    var onFinished: () -> Void
    @State private var fired = false

    var body: some View {
        TimelineView(.periodic(from: .now, by: 0.25)) { context in
            let remaining = max(0, endsAt.timeIntervalSince(context.date))
            Card {
                VStack(spacing: 10) {
                    Text("Satzpause").font(.subheadline.weight(.semibold)).foregroundStyle(.secondary)
                    Text(formatDuration(Int(remaining.rounded(.up)))).font(.system(size: 56, weight: .bold, design: .rounded)).monospacedDigit()
                    ProgressView(value: remaining, total: Double(max(total, 1)))
                    HStack {
                        Button("+15 s", action: onAdd).buttonStyle(.bordered)
                        Spacer()
                        Button("Pause überspringen", action: onSkip).buttonStyle(.borderedProminent).foregroundStyle(.black)
                    }
                }
            }
            .onChange(of: remaining <= 0) { _, done in
                if done && !fired { fired = true; onFinished() }
            }
        }
        .onChange(of: endsAt) { _, _ in fired = false }
    }
}

struct FinishSheet: View {
    @Environment(\.dismiss) private var dismiss
    var onFinish: (Double?, String) -> Void
    @State private var rpe: Double = 7
    @State private var notes = ""
    var body: some View {
        NavigationStack {
            Form {
                Section {
                    Stepper("Belastung (Session-RPE): \(String(format: "%g", locale: .keeper, rpe))", value: $rpe, in: 1...10, step: 0.5)
                    Text(rpeDescription).font(.caption).foregroundStyle(.secondary)
                } header: { Text("Wie anstrengend war die Einheit insgesamt?") } footer: {
                    Text("Session-RPE × Dauer ergibt die Trainingsbelastung, die für Empfehlungen und Wochenplanung genutzt wird.")
                }
                Section("Notizen") { TextField("Wie lief es?", text: $notes, axis: .vertical) }
            }
            .navigationTitle("Training abschließen")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Zurück") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) { Button("Abschließen") { dismiss(); onFinish(rpe, notes) } }
            }
        }
        .presentationDetents([.medium])
    }

    private var rpeDescription: String {
        switch rpe {
        case ..<4: "Sehr leicht"
        case 4..<6: "Moderat"
        case 6..<8: "Anstrengend"
        case 8..<9.5: "Sehr anstrengend"
        default: "Maximal"
        }
    }
}

struct FinishedView: View {
    var records: [PersonalRecord]
    var exercises: [String: Exercise]
    var onClose: () -> Void
    var body: some View {
        VStack(spacing: 20) {
            Spacer()
            Image(systemName: "checkmark.seal.fill").font(.system(size: 80)).foregroundStyle(.tint)
            Text("Stark gemacht!").font(.largeTitle.bold())
            if records.isEmpty {
                Text("Einheit gespeichert.").foregroundStyle(.secondary)
            } else {
                Card {
                    VStack(alignment: .leading, spacing: 8) {
                        Label("Neue persönliche Rekorde", systemImage: "trophy.fill").font(.headline).foregroundStyle(.yellow)
                        ForEach(records) { r in
                            Text("\(exercises[r.exerciseID]?.name ?? r.exerciseID): \(r.kind.label) – \(r.detail)").font(.subheadline)
                        }
                    }
                }
            }
            Spacer()
            BigButton(title: "Fertig", symbol: "checkmark", action: onClose)
        }
        .padding()
    }
}
