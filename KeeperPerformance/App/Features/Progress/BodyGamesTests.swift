import SwiftUI
import PhotosUI
import Charts
import KeeperCore

// MARK: - Körper

struct BodyView: View {
    @Environment(AppStore.self) private var store
    @State private var showWeight = false
    @State private var showMeasurement = false
    @State private var photoItem: PhotosPickerItem?
    @State private var range = 90

    var body: some View {
        let series = WeightStats.series(store.data.metrics)
        let shown = series.filter { $0.date > Date().addingTimeInterval(-Double(range) * 86400) }
        let trend = WeightStats.weeklyTrend(series)
        List {
            Section {
                Picker("Zeitraum", selection: $range) { Text("30 T").tag(30); Text("90 T").tag(90); Text("1 J").tag(365) }.pickerStyle(.segmented)
                if shown.isEmpty { Text("Noch keine Gewichtsdaten").foregroundStyle(.secondary) }
                else { WeightChart(points: shown, target: store.profile?.targetWeightKg).frame(height: 200) }
                if let p = store.profile {
                    Text(WeightStats.assessment(trendPerWeek: trend, goal: p.weightGoal, bodyWeight: store.latest(.gewicht)?.value ?? p.weightKg))
                        .font(.subheadline)
                }
                Button("Gewicht eintragen", systemImage: "plus") { showWeight = true }
            } header: { Text("Gewicht") } footer: {
                Text("Fokus: sportliche Leistungsfähigkeit und gesunde, nachhaltige Entwicklung – kurzfristige Schwankungen von ±1 kg sind normal.")
            }
            Section("Körperfett") {
                if let bf = store.latest(.koerperfett) {
                    HStack { Text(String(format: "%.1f %%", locale: .keeper, bf.value)).font(.headline); Spacer(); SourceBadge(source: bf.source) }
                } else {
                    Text("nicht verfügbar – optional manuell oder über eine Waage via Apple Health/Garmin").font(.caption).foregroundStyle(.secondary)
                }
                AddMetricRow(type: .koerperfett)
            }
            Section("Körpermaße") {
                ForEach(store.data.measurements.sorted { $0.date > $1.date }) { m in
                    VStack(alignment: .leading) {
                        Text(m.date, format: .dateTime.day().month().year()).font(.caption).foregroundStyle(.secondary)
                        Text([("Taille", m.waistCm), ("Hüfte", m.hipCm), ("Brust", m.chestCm), ("Arm", m.armCm), ("Oberschenkel", m.thighCm), ("Wade", m.calfCm)]
                            .compactMap { pair in pair.1.map { "\(pair.0) \(String(format: "%g", locale: .keeper, $0))" } }.joined(separator: " · ")).font(.subheadline)
                    }
                }
                .onDelete { idx in
                    let sorted = store.data.measurements.sorted { $0.date > $1.date }
                    let ids = idx.map { sorted[$0].id }
                    store.update { $0.measurements.removeAll { ids.contains($0.id) } }
                }
                Button("Maße eintragen", systemImage: "ruler") { showMeasurement = true }
            }
            Section {
                ScrollView(.horizontal) {
                    HStack {
                        ForEach(store.data.photos.sorted { $0.date > $1.date }) { p in
                            VStack {
                                if let img = UIImage(contentsOfFile: MediaStore.url(p.fileName).path) {
                                    Image(uiImage: img).resizable().scaledToFill().frame(width: 110, height: 150).clipShape(RoundedRectangle(cornerRadius: 10))
                                }
                                Text(p.date, format: .dateTime.day().month()).font(.caption2)
                            }
                            .contextMenu {
                                Button("Löschen", role: .destructive) {
                                    MediaStore.delete(p.fileName)
                                    store.update { $0.photos.removeAll { $0.id == p.id } }
                                }
                            }
                        }
                    }
                }
                PhotosPicker(selection: $photoItem, matching: .images) { Label("Foto hinzufügen", systemImage: "camera") }
            } header: { Text("Fortschrittsfotos (optional)") } footer: {
                Text("Fotos werden nur lokal auf deinem iPhone gespeichert, nicht an Apple Health oder die KI gesendet.")
            }
            Section("Verlauf") {
                ForEach(store.data.metrics.filter { $0.type == .gewicht }.sorted { $0.date > $1.date }.prefix(30)) { m in
                    HStack { Text(m.date, format: .dateTime.day().month().year()); Spacer(); Text(String(format: "%.1f kg", locale: .keeper, m.value)); SourceBadge(source: m.source) }
                        .swipeActions { if m.source == .manuell { Button("Löschen", role: .destructive) { store.deleteMetric(m.id) } } }
                }
            }
        }
        .navigationTitle("Körper")
        .sheet(isPresented: $showWeight) { AddWeightSheet() }
        .sheet(isPresented: $showMeasurement) { MeasurementSheet() }
        .onChange(of: photoItem) { _, item in
            guard let item else { return }
            Task {
                if let data = try? await item.loadTransferable(type: Data.self), let name = try? MediaStore.save(data, ext: "jpg") {
                    store.update { $0.photos.append(ProgressPhoto(fileName: name)) }
                }
                photoItem = nil
            }
        }
    }
}

struct AddMetricRow: View {
    @Environment(AppStore.self) private var store
    var type: MetricType
    @State private var value: Double?
    var body: some View {
        HStack {
            TextField("\(type.label) eintragen", value: $value, format: .number).keyboardType(.decimalPad)
            Text(type.unit).foregroundStyle(.secondary)
            Button("Speichern") { if let v = value { store.addMetric(type, value: v); value = nil } }.disabled(value == nil)
        }
    }
}

struct MeasurementSheet: View {
    @Environment(AppStore.self) private var store
    @Environment(\.dismiss) private var dismiss
    @State private var m = BodyMeasurement()
    var body: some View {
        NavigationStack {
            Form {
                DatePicker("Datum", selection: $m.date, displayedComponents: .date)
                row("Taille", $m.waistCm); row("Hüfte", $m.hipCm); row("Brust", $m.chestCm)
                row("Oberarm", $m.armCm); row("Oberschenkel", $m.thighCm); row("Wade", $m.calfCm)
            }
            .navigationTitle("Körpermaße")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Abbrechen") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) { Button("Speichern") { store.update { $0.measurements.append(m) }; dismiss() } }
            }
        }
    }
    private func row(_ title: String, _ v: Binding<Double?>) -> some View {
        HStack { Text(title); Spacer(); TextField("cm", value: v, format: .number).keyboardType(.decimalPad).multilineTextAlignment(.trailing).frame(width: 80); Text("cm").foregroundStyle(.secondary) }
    }
}

// MARK: - Leistungstests

struct TestsView: View {
    @Environment(AppStore.self) private var store
    @State private var adding: PerformanceTestType?
    @State private var showReaction = false

    var body: some View {
        let grouped = Dictionary(grouping: store.data.tests, by: \.type)
        List {
            Section {
                Button("Reaktionstest in der App starten", systemImage: "bolt.circle") { showReaction = true }
            }
            ForEach(Array(Set(PerformanceTestType.allCases.map(\.category))).sorted(), id: \.self) { category in
                Section(category) {
                    ForEach(PerformanceTestType.allCases.filter { $0.category == category }) { type in
                        let results = (grouped[type] ?? []).sorted { $0.date < $1.date }
                        DisclosureGroup {
                            Text(type.protocolText).font(.caption).foregroundStyle(.secondary)
                            if results.count >= 2 {
                                Chart(results) { r in
                                    LineMark(x: .value("Datum", r.date), y: .value(type.unit, r.value))
                                    PointMark(x: .value("Datum", r.date), y: .value(type.unit, r.value))
                                }
                                .chartYScale(domain: .automatic(includesZero: false)).frame(height: 120)
                            }
                            ForEach(results.reversed()) { r in
                                HStack {
                                    Text(r.date, format: .dateTime.day().month().year())
                                    Spacer()
                                    Text("\(String(format: "%g", locale: .keeper, r.value)) \(type.unit)")
                                    if r.isDemo { SourceBadge(source: .demo) }
                                }
                                .swipeActions { Button("Löschen", role: .destructive) { store.update { $0.tests.removeAll { $0.id == r.id } } } }
                            }
                            Button("Ergebnis eintragen", systemImage: "plus") { adding = type }
                        } label: {
                            HStack {
                                Text(type.label)
                                Spacer()
                                if let last = results.last { Text("\(String(format: "%g", locale: .keeper, last.value)) \(type.unit)").foregroundStyle(.secondary) }
                                if let imp = TestStats.improvement(results) {
                                    Text(String(format: "%+.0f %%", locale: .keeper, imp)).font(.caption.weight(.semibold)).foregroundStyle(imp >= 0 ? .green : .orange)
                                }
                            }
                        }
                    }
                }
            }
        }
        .navigationTitle("Leistungstests")
        .sheet(item: $adding) { AddTestSheet(type: $0) }
        .sheet(isPresented: $showReaction) { ReactionTestView() }
    }
}

struct AddTestSheet: View {
    @Environment(AppStore.self) private var store
    @Environment(\.dismiss) private var dismiss
    var type: PerformanceTestType
    @State private var value: Double?
    @State private var date = Date()
    @State private var note = ""
    var body: some View {
        NavigationStack {
            Form {
                Section { Text(type.protocolText).font(.caption) }
                HStack { TextField("Wert", value: $value, format: .number).keyboardType(.decimalPad); Text(type.unit) }
                DatePicker("Datum", selection: $date, displayedComponents: .date)
                TextField("Notiz", text: $note)
            }
            .navigationTitle(type.label)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Abbrechen") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Speichern") {
                        if let v = value {
                            let demo = store.isDemo
                            store.update { $0.tests.append(PerformanceTestResult(type: type, date: date, value: v, note: note, isDemo: demo)) }
                        }
                        dismiss()
                    }.disabled(value == nil)
                }
            }
        }
    }
}

/// Einfacher Reaktionstest: Tippe, sobald die Fläche grün wird. 5 Versuche, Mittelwert wird gespeichert.
struct ReactionTestView: View {
    @Environment(AppStore.self) private var store
    @Environment(\.dismiss) private var dismiss
    enum Phase { case bereit, warten, los, zuFrueh, fertig }
    @State private var phase: Phase = .bereit
    @State private var goTime: Date?
    @State private var results: [Double] = []
    @State private var task: Task<Void, Never>?

    var body: some View {
        NavigationStack {
            ZStack {
                color.ignoresSafeArea()
                VStack(spacing: 16) {
                    Text(title).font(.largeTitle.bold()).foregroundStyle(.black)
                    Text(subtitle).font(.headline).foregroundStyle(.black.opacity(0.7)).multilineTextAlignment(.center)
                    if !results.isEmpty {
                        Text(results.map { "\(Int($0)) ms" }.joined(separator: " · ")).foregroundStyle(.black)
                    }
                }.padding()
            }
            .contentShape(Rectangle())
            .onTapGesture(perform: tap)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Schließen") { task?.cancel(); dismiss() } } }
        }
    }

    private var color: Color {
        switch phase {
        case .bereit, .fertig: Color(white: 0.85)
        case .warten: .red
        case .los: .green
        case .zuFrueh: .orange
        }
    }
    private var title: String {
        switch phase {
        case .bereit: "Reaktionstest"
        case .warten: "Warten …"
        case .los: "JETZT!"
        case .zuFrueh: "Zu früh!"
        case .fertig: "Ø \(Int(results.reduce(0, +) / Double(max(results.count, 1)))) ms"
        }
    }
    private var subtitle: String {
        switch phase {
        case .bereit: "Tippe, um zu starten. Tippe so schnell wie möglich, sobald der Bildschirm grün wird. 5 Versuche."
        case .warten: "Noch nicht tippen"
        case .los: "Tippen!"
        case .zuFrueh: "Tippe, um den Versuch zu wiederholen."
        case .fertig: "Ergebnis gespeichert. Tippe für einen neuen Test."
        }
    }

    private func tap() {
        switch phase {
        case .bereit, .zuFrueh: startTrial()
        case .fertig: results = []; startTrial()
        case .warten: task?.cancel(); phase = .zuFrueh
        case .los:
            if let g = goTime { results.append(Date().timeIntervalSince(g) * 1000) }
            if results.count >= 5 {
                let avg = results.reduce(0, +) / Double(results.count)
                let demo = store.isDemo
                store.update { $0.tests.append(PerformanceTestResult(type: .reaktionApp, value: avg.rounded(), note: "App-Test, 5 Versuche", isDemo: demo)) }
                phase = .fertig
            } else {
                startTrial()
            }
        }
    }

    private func startTrial() {
        phase = .warten
        task?.cancel()
        task = Task {
            try? await Task.sleep(for: .milliseconds(Int.random(in: 1200...3500)))
            guard !Task.isCancelled else { return }
            goTime = Date()
            phase = .los
        }
    }
}

// MARK: - Spiele

struct GamesView: View {
    @Environment(AppStore.self) private var store
    @State private var editing: GameRecord?
    var body: some View {
        let games = store.data.games.sorted { $0.date > $1.date }
        let totalSaves = games.reduce(0) { $0 + $1.saves }
        let totalShots = games.reduce(0) { $0 + $1.shotsFaced }
        List {
            if !games.isEmpty {
                Section("Saison-Statistik") {
                    LabeledContent("Spiele", value: "\(games.count)")
                    LabeledContent("Paraden gesamt", value: "\(totalSaves)")
                    LabeledContent("Fangquote", value: totalShots > 0 ? String(format: "%.1f %%", locale: .keeper, Double(totalSaves) / Double(totalShots) * 100) : "–")
                    LabeledContent("Ø Bewertung", value: String(format: "%.1f", locale: .keeper, Double(games.reduce(0) { $0 + $1.rating }) / Double(games.count)))
                    Chart(games.filter { $0.savePercentage != nil }.reversed()) { g in
                        LineMark(x: .value("Datum", g.date), y: .value("Quote", g.savePercentage ?? 0))
                        PointMark(x: .value("Datum", g.date), y: .value("Quote", g.savePercentage ?? 0))
                    }.frame(height: 140)
                }
            }
            Section {
                Button("Spiel dokumentieren", systemImage: "plus") { editing = GameRecord(isDemo: store.isDemo) }
                ForEach(games) { g in
                    Button { editing = g } label: {
                        HStack {
                            VStack(alignment: .leading) {
                                Text(g.opponent.isEmpty ? "Spiel" : "vs. \(g.opponent)").font(.subheadline.weight(.semibold))
                                Text("\(g.date.formatted(.dateTime.day().month().year().locale(.keeper))) · \(g.minutesPlayed) min · \(g.saves) Paraden · \(g.goalsAgainst) Gegentore")
                                    .font(.caption).foregroundStyle(.secondary)
                            }
                            Spacer()
                            if let p = g.savePercentage { Text(String(format: "%.0f %%", locale: .keeper, p)).font(.headline) }
                        }
                    }.foregroundStyle(.primary)
                }
                .onDelete { idx in
                    let ids = idx.map { games[$0].id }
                    store.update { $0.games.removeAll { ids.contains($0.id) } }
                }
            }
        }
        .navigationTitle("Spiele")
        .sheet(item: $editing) { GameEditor(game: $0) }
    }
}

struct GameEditor: View {
    @Environment(AppStore.self) private var store
    @Environment(\.dismiss) private var dismiss
    @State var game: GameRecord
    var body: some View {
        NavigationStack {
            Form {
                TextField("Gegner", text: $game.opponent)
                DatePicker("Datum", selection: $game.date)
                Toggle("Heimspiel", isOn: $game.homeGame)
                Stepper("Einsatzzeit: \(game.minutesPlayed) min", value: $game.minutesPlayed, in: 0...70, step: 5)
                Section("Statistik") {
                    Stepper("Paraden: \(game.saves)", value: $game.saves, in: 0...60)
                    Stepper("Gegentore: \(game.goalsAgainst)", value: $game.goalsAgainst, in: 0...60)
                    Stepper("7 m gehalten: \(game.sevenMeterSaves)", value: $game.sevenMeterSaves, in: 0...20)
                    Stepper("7 m gesamt: \(game.sevenMeterFaced)", value: $game.sevenMeterFaced, in: 0...20)
                    if let p = game.savePercentage { LabeledContent("Fangquote", value: String(format: "%.1f %%", locale: .keeper, p)) }
                }
                Section("Subjektive Leistung") {
                    Stepper("Bewertung: \(game.rating)/10", value: $game.rating, in: 1...10)
                    TextField("Notizen (Stärken, Fehler, Gegnerwerfer …)", text: $game.notes, axis: .vertical)
                }
            }
            .navigationTitle("Spiel")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Abbrechen") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Speichern") {
                        let g = game
                        store.update { d in
                            if let i = d.games.firstIndex(where: { $0.id == g.id }) { d.games[i] = g } else { d.games.append(g) }
                        }
                        dismiss()
                    }
                }
            }
        }
    }
}
