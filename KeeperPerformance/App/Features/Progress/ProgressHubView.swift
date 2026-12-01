import SwiftUI
import Charts
import KeeperCore

struct ProgressHubView: View {
    @Environment(AppStore.self) private var store

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 16) {
                    goalsCard
                    NavigationLink { StrengthView() } label: { StrengthSummaryCard() }.buttonStyle(.plain)
                    TrainingVolumeCard()
                    NavigationLink { BodyView() } label: { WeightSummaryCard() }.buttonStyle(.plain)
                    SleepRecoveryCard()
                    LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], spacing: 12) {
                        NavigationLink { RecordsView() } label: { HubTile(title: "Rekorde", symbol: "trophy.fill", detail: "\(RecordTracker.records(from: store.data.sessions).filter { $0.kind == .schwerstesGewicht }.count) Übungen") }
                        NavigationLink { TestsView() } label: { HubTile(title: "Leistungstests", symbol: "stopwatch.fill", detail: "\(store.data.tests.count) Ergebnisse") }
                        NavigationLink { GamesView() } label: { HubTile(title: "Spiele", symbol: "sportscourt.fill", detail: "\(store.data.games.count) dokumentiert") }
                        NavigationLink { BodyView() } label: { HubTile(title: "Körper", symbol: "figure.arms.open", detail: "Gewicht, Maße, Fotos") }
                    }
                    .buttonStyle(.plain)
                }
                .padding()
            }
            .background(Color.appBackground)
            .navigationTitle("Fortschritt")
        }
    }

    private var goalsCard: some View {
        let weeks = TrainingStats.weekly(sessions: store.data.sessions, mobility: store.data.mobilityCompletions, weeks: 4)
        let target = max(1, (store.profile?.seasonPhase.strengthSessionsPerWeek ?? 2))
        let avg = weeks.isEmpty ? 0 : Double(weeks.map(\.sessions).reduce(0, +)) / Double(weeks.count)
        let mobilityAvg = weeks.isEmpty ? 0 : weeks.map(\.mobilityMinutes).reduce(0, +) / Double(weeks.count)
        return Card {
            VStack(alignment: .leading, spacing: 10) {
                SectionTitle(title: "Zielerreichung (Ø 4 Wochen)", symbol: "target")
                ProgressRow(title: "Einheiten pro Woche (Ziel \(target))", done: Int(avg.rounded()), total: target)
                ProgressRow(title: "Mobility-Minuten pro Woche (Ziel 60)", done: Int(mobilityAvg), total: 60)
                if let p = store.profile, let target = p.targetWeightKg, let w = store.latest(.gewicht)?.value {
                    Text("Gewicht: \(String(format: "%.1f", locale: .keeper, w)) kg · Ziel \(String(format: "%.1f", locale: .keeper, target)) kg (\(String(format: "%+.1f", locale: .keeper, w - target)) kg)")
                        .font(.subheadline)
                }
                if !store.profile!.personalGoalsText.isEmpty {
                    Text("Persönliches Ziel: \(store.profile!.personalGoalsText)").font(.caption).foregroundStyle(.secondary)
                }
            }
        }
    }
}

struct HubTile: View {
    var title: String
    var symbol: String
    var detail: String
    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Image(systemName: symbol).font(.title2).foregroundStyle(.tint)
            Text(title).font(.headline)
            Text(detail).font(.caption).foregroundStyle(.secondary)
        }
        .frame(maxWidth: .infinity, minHeight: 100, alignment: .leading)
        .padding()
        .background(Color.cardBackground, in: RoundedRectangle(cornerRadius: 16))
    }
}

// MARK: - Kraft

struct StrengthSummaryCard: View {
    @Environment(AppStore.self) private var store
    var body: some View {
        let tracked = TrainingStats.trackedExercises(sessions: store.data.sessions)
        Card {
            VStack(alignment: .leading, spacing: 8) {
                SectionTitle(title: "Kraftentwicklung", symbol: "chart.line.uptrend.xyaxis", trailing: AnyView(Image(systemName: "chevron.right").foregroundStyle(.secondary)))
                if let first = tracked.first {
                    let curve = TrainingStats.strengthCurve(exerciseID: first, sessions: store.data.sessions)
                    Text("\(store.catalog.exercises[first]?.name ?? first) – geschätztes 1RM").font(.caption).foregroundStyle(.secondary)
                    Chart(Array(curve.enumerated()), id: \.offset) { _, p in
                        LineMark(x: .value("Datum", p.date), y: .value("1RM", p.e1rm)).interpolationMethod(.monotone)
                        PointMark(x: .value("Datum", p.date), y: .value("1RM", p.e1rm))
                    }
                    .chartYScale(domain: .automatic(includesZero: false))
                    .frame(height: 140)
                } else {
                    Text("Sobald du Gewichte protokollierst, siehst du hier deine Kraftkurve.").font(.subheadline).foregroundStyle(.secondary)
                }
            }
        }
    }
}

struct StrengthView: View {
    @Environment(AppStore.self) private var store
    @State private var exerciseID: String?
    var body: some View {
        let tracked = TrainingStats.trackedExercises(sessions: store.data.sessions)
        List {
            if tracked.isEmpty {
                ContentUnavailableView("Keine Kraftdaten", systemImage: "dumbbell")
            } else {
                Picker("Übung", selection: Binding(get: { exerciseID ?? tracked[0] }, set: { exerciseID = $0 })) {
                    ForEach(tracked, id: \.self) { Text(store.catalog.exercises[$0]?.name ?? $0).tag($0) }
                }
                let id = exerciseID ?? tracked[0]
                let curve = TrainingStats.strengthCurve(exerciseID: id, sessions: store.data.sessions)
                Section("Geschätztes 1RM (Epley)") {
                    Chart(Array(curve.enumerated()), id: \.offset) { _, p in
                        LineMark(x: .value("Datum", p.date), y: .value("kg", p.e1rm)).interpolationMethod(.monotone)
                        PointMark(x: .value("Datum", p.date), y: .value("kg", p.e1rm))
                    }
                    .chartYScale(domain: .automatic(includesZero: false))
                    .frame(height: 220)
                    if let first = curve.first, let last = curve.last, curve.count > 1 {
                        Text("Veränderung: \(String(format: "%+.1f", locale: .keeper, last.e1rm - first.e1rm)) kg (\(String(format: "%+.0f", locale: .keeper, (last.e1rm / first.e1rm - 1) * 100)) %)")
                            .font(.subheadline)
                    }
                }
                Section("Rekorde") {
                    ForEach(RecordTracker.records(from: store.data.sessions).filter { $0.exerciseID == id }) { r in
                        LabeledContent(r.kind.label, value: r.detail)
                    }
                }
            }
        }
        .navigationTitle("Kraft")
    }
}

struct RecordsView: View {
    @Environment(AppStore.self) private var store
    var body: some View {
        let records = RecordTracker.records(from: store.data.sessions).filter { $0.kind == .schwerstesGewicht || $0.kind == .geschaetztes1RM || $0.kind == .meisteWiederholungen || $0.kind == .laengsteZeit }
        let grouped = Dictionary(grouping: records, by: \.exerciseID)
        List {
            if records.isEmpty { ContentUnavailableView("Noch keine Rekorde", systemImage: "trophy") }
            ForEach(grouped.keys.sorted { (store.catalog.exercises[$0]?.name ?? $0) < (store.catalog.exercises[$1]?.name ?? $1) }, id: \.self) { id in
                Section(store.catalog.exercises[id]?.name ?? id) {
                    ForEach(grouped[id] ?? []) { r in
                        HStack {
                            Text(r.kind.label)
                            Spacer()
                            VStack(alignment: .trailing) {
                                Text(r.detail).font(.subheadline.weight(.semibold))
                                Text(r.date, format: .dateTime.day().month().year()).font(.caption2).foregroundStyle(.secondary)
                            }
                        }
                    }
                }
            }
        }
        .navigationTitle("Persönliche Rekorde")
    }
}

// MARK: - Volumen & Häufigkeit

struct TrainingVolumeCard: View {
    @Environment(AppStore.self) private var store
    @State private var metric = 0
    var body: some View {
        let weeks = TrainingStats.weekly(sessions: store.data.sessions, mobility: store.data.mobilityCompletions, weeks: 10)
        Card {
            VStack(alignment: .leading, spacing: 10) {
                SectionTitle(title: "Training pro Woche", symbol: "chart.bar.fill")
                Picker("", selection: $metric) {
                    Text("Einheiten").tag(0); Text("Volumen").tag(1); Text("Belastung").tag(2); Text("Mobility").tag(3)
                }.pickerStyle(.segmented)
                Chart(weeks) { w in
                    BarMark(x: .value("Woche", w.weekStart, unit: .weekOfYear), y: .value(label, value(w)))
                        .foregroundStyle(Color.accentColor.gradient)
                }
                .frame(height: 160)
                Text(caption).font(.caption2).foregroundStyle(.secondary)
            }
        }
    }
    private var label: String { ["Einheiten", "kg", "Belastung", "Minuten"][metric] }
    private var caption: String {
        ["Abgeschlossene Einheiten", "Summe Gewicht × Wiederholungen aller Arbeitssätze", "Session-RPE × Minuten", "Absolvierte Mobility-Minuten"][metric]
    }
    private func value(_ w: WeekStat) -> Double {
        switch metric {
        case 0: Double(w.sessions)
        case 1: w.volumeKg
        case 2: w.load
        default: w.mobilityMinutes
        }
    }
}

// MARK: - Gewicht

struct WeightSummaryCard: View {
    @Environment(AppStore.self) private var store
    var body: some View {
        let series = WeightStats.series(store.data.metrics)
        let recent = series.filter { $0.date > Date().addingTimeInterval(-90 * 86400) }
        Card {
            VStack(alignment: .leading, spacing: 8) {
                SectionTitle(title: "Gewichtsentwicklung", symbol: "scalemass.fill", trailing: AnyView(Image(systemName: "chevron.right").foregroundStyle(.secondary)))
                if recent.isEmpty {
                    Text("Noch keine Gewichtsdaten.").foregroundStyle(.secondary)
                } else {
                    WeightChart(points: recent, target: store.profile?.targetWeightKg).frame(height: 150)
                    HStack {
                        if let last = recent.last {
                            stat("Aktuell", String(format: "%.1f kg", locale: .keeper, last.value))
                            if let a7 = last.avg7 { stat("Ø 7 Tage", String(format: "%.1f", locale: .keeper, a7)) }
                            if let a30 = last.avg30 { stat("Ø 30 Tage", String(format: "%.1f", locale: .keeper, a30)) }
                        }
                    }
                }
            }
        }
    }
    private func stat(_ t: String, _ v: String) -> some View {
        VStack(alignment: .leading) { Text(t).font(.caption2).foregroundStyle(.secondary); Text(v).font(.subheadline.weight(.semibold)) }
            .frame(maxWidth: .infinity, alignment: .leading)
    }
}

struct WeightChart: View {
    var points: [WeightPoint]
    var target: Double?
    var body: some View {
        Chart {
            ForEach(points) { p in
                PointMark(x: .value("Datum", p.date), y: .value("kg", p.value)).foregroundStyle(.secondary).symbolSize(16)
                if let a = p.avg7 {
                    LineMark(x: .value("Datum", p.date), y: .value("kg", a), series: .value("Reihe", "Ø 7 Tage"))
                        .foregroundStyle(Color.accentColor)
                }
                if let a = p.avg30 {
                    LineMark(x: .value("Datum", p.date), y: .value("kg", a), series: .value("Reihe", "Ø 30 Tage"))
                        .foregroundStyle(.blue).lineStyle(StrokeStyle(lineWidth: 1.5, dash: [4, 3]))
                }
            }
            if let target {
                RuleMark(y: .value("Ziel", target)).foregroundStyle(.orange).lineStyle(StrokeStyle(dash: [2, 4]))
                    .annotation(position: .top, alignment: .leading) { Text("Ziel").font(.caption2).foregroundStyle(.orange) }
            }
        }
        .chartYScale(domain: .automatic(includesZero: false))
    }
}

// MARK: - Schlaf & Regeneration

struct SleepRecoveryCard: View {
    @Environment(AppStore.self) private var store
    @State private var metric: MetricType = .schlafdauer
    var body: some View {
        let from = Date().addingTimeInterval(-30 * 86400)
        let samples = MetricSelector.preferred(store.data.metrics).filter { $0.type == metric && $0.date >= from }.sorted { $0.date < $1.date }
        Card {
            VStack(alignment: .leading, spacing: 10) {
                SectionTitle(title: "Schlaf & Regeneration (30 Tage)", symbol: "bed.double.fill")
                Picker("", selection: $metric) {
                    Text("Schlaf").tag(MetricType.schlafdauer); Text("HRV").tag(MetricType.hrv)
                    Text("Ruhepuls").tag(MetricType.ruhepuls); Text("Body Battery").tag(MetricType.bodyBattery)
                }.pickerStyle(.segmented)
                if samples.isEmpty {
                    Text("\(metric.label): nicht verfügbar. \(metric.possibleSources.contains(.appleHealth) ? "Apple Health oder Garmin verbinden." : "Nur über Garmin Connect verfügbar.")")
                        .font(.subheadline).foregroundStyle(.secondary)
                } else {
                    Chart(samples) { s in
                        if metric == .schlafdauer {
                            BarMark(x: .value("Tag", s.date, unit: .day), y: .value(metric.unit, s.value)).foregroundStyle(Color.indigo.gradient)
                        } else {
                            LineMark(x: .value("Tag", s.date), y: .value(metric.unit, s.value)).foregroundStyle(Color.accentColor)
                            PointMark(x: .value("Tag", s.date), y: .value(metric.unit, s.value)).symbolSize(12)
                        }
                    }
                    .chartYScale(domain: .automatic(includesZero: metric == .schlafdauer))
                    .frame(height: 150)
                    HStack {
                        Text("Ø \(metric.format(samples.map(\.value).reduce(0, +) / Double(samples.count))) \(metric == .schlafdauer ? "" : metric.unit)")
                            .font(.subheadline.weight(.semibold))
                        Spacer()
                        if let src = samples.last?.source { SourceBadge(source: src) }
                    }
                }
            }
        }
    }
}
