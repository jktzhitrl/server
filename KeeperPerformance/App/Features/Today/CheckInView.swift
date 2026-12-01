import SwiftUI
import KeeperCore

struct CheckInView: View {
    @Environment(AppStore.self) private var store
    @Environment(\.dismiss) private var dismiss
    @State private var checkIn = DailyCheckIn()
    @State private var newPainArea: BodyArea = .leiste
    @State private var newPainLevel = 3

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    ScalePicker(title: "Energielevel", lowLabel: "sehr niedrig", highLabel: "sehr hoch", value: $checkIn.energy)
                    ScalePicker(title: "Schlafqualität", lowLabel: "sehr schlecht", highLabel: "sehr gut", value: $checkIn.sleepQuality)
                    ScalePicker(title: "Muskelkater", lowLabel: "keiner", highLabel: "stark", value: $checkIn.soreness)
                    ScalePicker(title: "Motivation", lowLabel: "keine", highLabel: "sehr hoch", value: $checkIn.motivation)
                    ScalePicker(title: "Stress", lowLabel: "kein", highLabel: "sehr hoch", value: $checkIn.stress)
                    ScalePicker(title: "Allgemeines Wohlbefinden", lowLabel: "schlecht", highLabel: "sehr gut", value: $checkIn.wellbeing)
                }
                Section {
                    ForEach(checkIn.pains) { p in
                        HStack {
                            Text(p.area.label)
                            Spacer()
                            Text("\(p.intensity)/10").monospacedDigit().foregroundStyle(p.intensity >= 6 ? .red : .orange)
                        }
                    }
                    .onDelete { checkIn.pains.remove(atOffsets: $0) }
                    Picker("Bereich", selection: $newPainArea) {
                        ForEach(BodyArea.allCases) { Text($0.label).tag($0) }
                    }
                    Stepper("Stärke: \(newPainLevel)/10", value: $newPainLevel, in: 1...10)
                    Button("Beschwerde hinzufügen", systemImage: "plus") {
                        checkIn.pains.append(PainReport(area: newPainArea, intensity: newPainLevel))
                    }
                } header: { Text("Schmerzen & Beschwerden") } footer: {
                    Text("Bei Beschwerden schlägt die App keine Belastungssteigerung vor und plant schonender. Bei starken oder anhaltenden Schmerzen bitte ärztlich bzw. physiotherapeutisch abklären lassen.")
                }
                Section("Notiz") {
                    TextField("Optional", text: $checkIn.note, axis: .vertical)
                }
            }
            .navigationTitle("Täglicher Check-in")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Abbrechen") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Speichern") {
                        checkIn.date = Date()
                        checkIn.isDemo = store.isDemo
                        store.saveCheckIn(checkIn)
                        dismiss()
                    }
                }
            }
            .onAppear { if let existing = store.todaysCheckIn() { checkIn = existing } }
        }
    }
}

struct CoachView: View {
    @Environment(AppStore.self) private var store
    @Environment(\.dismiss) private var dismiss
    @State private var input = ""
    @State private var loading = false
    @State private var useAI = false

    private var aiAvailable: Bool {
        store.data.settings.aiEnabled && store.data.settings.aiConsent && KeychainStore.read(AICoachClient.keyName) != nil && !store.isDemo
    }

    var body: some View {
        NavigationStack {
            VStack(spacing: 0) {
                ScrollViewReader { proxy in
                    ScrollView {
                        LazyVStack(alignment: .leading, spacing: 12) {
                            if store.data.coachHistory.isEmpty {
                                Text("Frag mich etwas zu Training, Regeneration oder Übungen.").foregroundStyle(.secondary)
                            }
                            ForEach(store.data.coachHistory) { m in MessageBubble(message: m).id(m.id) }
                            if loading { ProgressView("Coach denkt nach …").padding() }
                            VStack(alignment: .leading, spacing: 8) {
                                ForEach(RuleBasedCoach.suggestedQuestions, id: \.self) { q in
                                    Button(q) { send(q) }.font(.subheadline).buttonStyle(.bordered)
                                }
                            }.padding(.top, 8)
                        }
                        .padding()
                    }
                    .onChange(of: store.data.coachHistory.count) { _, _ in
                        if let last = store.data.coachHistory.last { withAnimation { proxy.scrollTo(last.id, anchor: .bottom) } }
                    }
                }
                Divider()
                VStack(spacing: 6) {
                    if aiAvailable {
                        Toggle("KI-Coach verwenden (sendet zusammengefasste Trainingsdaten)", isOn: $useAI).font(.caption)
                    }
                    HStack {
                        TextField("Frage stellen …", text: $input, axis: .vertical).textFieldStyle(.roundedBorder)
                        Button { send(input) } label: { Image(systemName: "arrow.up.circle.fill").font(.title) }
                            .disabled(input.trimmingCharacters(in: .whitespaces).isEmpty || loading)
                    }
                    Text("Empfehlungen ersetzen keine ärztliche Beratung. Keine Diagnosen.").font(.caption2).foregroundStyle(.secondary)
                }.padding()
            }
            .navigationTitle("Coach")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Schließen") { dismiss() } }
                ToolbarItem(placement: .primaryAction) {
                    Menu { Button("Verlauf löschen", role: .destructive) { store.update { $0.coachHistory = [] } } } label: { Image(systemName: "ellipsis.circle") }
                }
            }
        }
    }

    private func send(_ text: String) {
        let q = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !q.isEmpty, let ctx = store.coachContext() else { return }
        input = ""
        let history = store.data.coachHistory
        store.update { $0.coachHistory.append(CoachMessage(role: .nutzer, text: q)) }
        if useAI && aiAvailable {
            loading = true
            Task {
                do {
                    let answer = try await AICoachClient().ask(q, context: ctx.summary(), history: history)
                    store.update { $0.coachHistory.append(CoachMessage(role: .coach, text: answer, origin: .ki)) }
                } catch {
                    let fallback = RuleBasedCoach().answer(q, context: ctx)
                    store.update { $0.coachHistory.append(CoachMessage(role: .coach,
                        text: "KI nicht erreichbar (\(error.localizedDescription)). Regelbasierte Antwort:\n\n\(fallback)", origin: .regelbasiert)) }
                }
                loading = false
            }
        } else {
            let answer = RuleBasedCoach().answer(q, context: ctx)
            store.update { $0.coachHistory.append(CoachMessage(role: .coach, text: answer, origin: .regelbasiert)) }
        }
    }
}

struct MessageBubble: View {
    var message: CoachMessage
    var body: some View {
        HStack {
            if message.role == .nutzer { Spacer(minLength: 40) }
            VStack(alignment: .leading, spacing: 4) {
                if let o = message.origin {
                    Label(o.label, systemImage: o == .ki ? "sparkles" : "list.bullet.rectangle")
                        .font(.caption2.weight(.semibold)).foregroundStyle(o == .ki ? .purple : .secondary)
                }
                Text(message.text).font(.subheadline).textSelection(.enabled)
            }
            .padding(12)
            .background(message.role == .nutzer ? Color.accentColor.opacity(0.25) : Color.cardBackground,
                        in: RoundedRectangle(cornerRadius: 14))
            if message.role == .coach { Spacer(minLength: 40) }
        }
    }
}
