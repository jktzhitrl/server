import SwiftUI
import KeeperCore

struct CalendarScreen: View {
    @Environment(AppStore.self) private var store
    @Binding var showWorkout: Bool
    @State private var mode = 1
    @State private var selected = Calendar.keeper.startOfDay(for: Date())
    @State private var editing: CalendarEvent?
    @State private var showChanges = false
    @State private var mobilityRoutine: MobilityRoutine?
    private let cal = Calendar.keeper

    var body: some View {
        NavigationStack {
            VStack(spacing: 0) {
                Picker("Ansicht", selection: $mode) { Text("Tag").tag(0); Text("Woche").tag(1); Text("Monat").tag(2) }
                    .pickerStyle(.segmented).padding(.horizontal).padding(.top, 8)
                header
                switch mode {
                case 0: dayList(selected)
                case 1: weekView
                default: monthView
                }
            }
            .background(Color.appBackground)
            .navigationTitle("Kalender")
            .toolbar {
                ToolbarItem(placement: .primaryAction) {
                    Menu {
                        Button("Termin hinzufügen", systemImage: "plus") { editing = newEvent() }
                        Button("Woche automatisch planen", systemImage: "wand.and.stars") { store.planWeek(containing: selected) }
                        Button("Änderungsprotokoll", systemImage: "clock.arrow.circlepath") { showChanges = true }
                    } label: { Image(systemName: "plus.circle.fill").font(.title3) }
                }
            }
            .sheet(item: $editing) { EventEditorView(event: $0) }
            .sheet(isPresented: $showChanges) { PlanChangesView() }
            .fullScreenCover(item: $mobilityRoutine) { MobilityPlayerView(routine: $0) }
        }
    }

    private var header: some View {
        HStack {
            Button { shift(-1) } label: { Image(systemName: "chevron.left") }
            Spacer()
            Text(headerTitle).font(.headline)
            Spacer()
            Button { shift(1) } label: { Image(systemName: "chevron.right") }
        }
        .padding()
        .overlay(alignment: .bottom) {
            if !cal.isDateInToday(selected) {
                Button("Heute") { selected = cal.startOfDay(for: Date()) }.font(.caption).offset(y: 8)
            }
        }
    }

    private var headerTitle: String {
        switch mode {
        case 0: return selected.dayOnly
        case 1:
            let start = cal.dateInterval(of: .weekOfYear, for: selected)?.start ?? selected
            let end = cal.date(byAdding: .day, value: 6, to: start) ?? start
            return "\(start.formatted(.dateTime.day().month(.abbreviated).locale(.keeper))) – \(end.formatted(.dateTime.day().month(.abbreviated).year().locale(.keeper)))"
        default: return selected.formatted(.dateTime.month(.wide).year().locale(.keeper))
        }
    }

    private func shift(_ dir: Int) {
        let comp: Calendar.Component = mode == 0 ? .day : (mode == 1 ? .weekOfYear : .month)
        selected = cal.date(byAdding: comp, value: dir, to: selected) ?? selected
    }

    private func newEvent(on day: Date? = nil) -> CalendarEvent {
        let d = day ?? selected
        return CalendarEvent(kind: .krafttraining, title: "Krafttraining",
                             start: (store.profile?.preferredTrainingTime ?? TimeOfDay(hour: 17)).on(d), durationMinutes: 60)
    }

    // MARK: Tag

    private func dayList(_ day: Date) -> some View {
        let events = store.events(on: day)
        return List {
            if events.isEmpty {
                Text("Keine Einträge").foregroundStyle(.secondary)
            }
            ForEach(events) { e in
                Button { editing = e } label: {
                    VStack(alignment: .leading, spacing: 4) {
                        EventRow(event: e, onStart: canStart(e) ? { start(e) } : nil)
                        if let reason = e.autoReason {
                            Text(reason).font(.caption2).foregroundStyle(.secondary)
                        }
                    }
                }
                .foregroundStyle(.primary)
                .swipeActions {
                    Button(role: .destructive) { store.deleteEvent(e) } label: { Label("Löschen", systemImage: "trash") }
                    Button { var c = e; c.locked.toggle(); store.saveEvent(c) } label: {
                        Label(e.locked ? "Lösen" : "Fixieren", systemImage: e.locked ? "lock.open" : "lock")
                    }.tint(.gray)
                }
            }
            Button("Eintrag hinzufügen", systemImage: "plus") { editing = newEvent(on: day) }
        }
    }

    private func canStart(_ e: CalendarEvent) -> Bool {
        !e.isCompleted && (e.templateID != nil || e.mobilityRoutineID != nil) && cal.isDateInToday(e.start)
    }

    private func start(_ e: CalendarEvent) {
        if let tid = e.templateID, let t = store.catalog.templates[tid] {
            _ = store.startWorkout(t, eventID: e.id)
            showWorkout = true
        } else if let rid = e.mobilityRoutineID, let r = store.catalog.routines[rid] {
            mobilityRoutine = r
        }
    }

    // MARK: Woche

    private var weekView: some View {
        let start = cal.dateInterval(of: .weekOfYear, for: selected)?.start ?? selected
        return List {
            ForEach(0..<7, id: \.self) { offset in
                let day = cal.date(byAdding: .day, value: offset, to: start) ?? start
                let events = store.events(on: day)
                Section {
                    if events.isEmpty { Text("frei").font(.caption).foregroundStyle(.tertiary) }
                    ForEach(events) { e in
                        Button { editing = e } label: { EventRow(event: e, onStart: canStart(e) ? { self.start(e) } : nil) }
                            .foregroundStyle(.primary)
                    }
                } header: {
                    HStack {
                        Text(day.formatted(.dateTime.weekday(.wide).day().month(.abbreviated).locale(.keeper)))
                            .foregroundStyle(cal.isDateInToday(day) ? Color.accentColor : .secondary)
                        Spacer()
                        let load = loadLabel(events)
                        if !load.isEmpty { Text(load).font(.caption2) }
                    }
                }
            }
            Section {
                Button("Diese Woche automatisch planen", systemImage: "wand.and.stars") { store.planWeek(containing: selected) }
            } footer: {
                Text("Automatische Einträge (Zauberstab) berücksichtigen Spiele, Mannschaftstraining, Saisonphase, Zeit und Erholung. Fixierte (Schloss) und manuelle Einträge bleiben unverändert.")
            }
        }
    }

    private func loadLabel(_ events: [CalendarEvent]) -> String {
        let hard = events.filter { $0.intensity == .hoch && $0.kind.isTraining }.count
        if events.contains(where: { $0.kind == .spiel }) { return "Spieltag" }
        if hard >= 2 { return "Hohe Belastung" }
        return ""
    }

    // MARK: Monat

    private var monthView: some View {
        let interval = cal.dateInterval(of: .month, for: selected)!
        let firstWeekday = Weekday.of(interval.start).mondayIndex
        let days = cal.range(of: .day, in: .month, for: selected)?.count ?? 30
        let cells: [Date?] = Array(repeating: nil, count: firstWeekday) + (0..<days).map { cal.date(byAdding: .day, value: $0, to: interval.start) }
        return ScrollView {
            VStack(spacing: 8) {
                HStack { ForEach(Weekday.mondayFirst) { Text($0.short).font(.caption).frame(maxWidth: .infinity).foregroundStyle(.secondary) } }
                LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 4), count: 7), spacing: 4) {
                    ForEach(Array(cells.enumerated()), id: \.offset) { _, day in
                        if let day {
                            Button { selected = day; mode = 0 } label: { MonthCell(day: day, events: store.events(on: day), isSelected: cal.isDate(day, inSameDayAs: selected)) }
                                .buttonStyle(.plain)
                        } else {
                            Color.clear.frame(height: 54)
                        }
                    }
                }
                HStack(spacing: 12) {
                    legend(.orange, "Spiel"); legend(.accentColor, "Training"); legend(.blue, "Mobility/Regeneration")
                }.font(.caption2).padding(.top, 8)
            }.padding()
        }
    }

    private func legend(_ c: Color, _ t: String) -> some View {
        HStack(spacing: 4) { Circle().fill(c).frame(width: 8, height: 8); Text(t) }
    }
}

struct MonthCell: View {
    var day: Date
    var events: [CalendarEvent]
    var isSelected: Bool
    var body: some View {
        VStack(spacing: 4) {
            Text("\(Calendar.keeper.component(.day, from: day))").font(.subheadline.weight(Calendar.keeper.isDateInToday(day) ? .bold : .regular))
            HStack(spacing: 2) {
                ForEach(events.prefix(4)) { e in
                    Circle().fill(color(e)).frame(width: 6, height: 6).opacity(e.isCompleted ? 0.4 : 1)
                }
            }.frame(height: 6)
        }
        .frame(maxWidth: .infinity, minHeight: 54)
        .background(isSelected ? Color.accentColor.opacity(0.2) : Color.cardBackground, in: RoundedRectangle(cornerRadius: 10))
    }

    private func color(_ e: CalendarEvent) -> Color {
        switch e.kind {
        case .spiel: .orange
        case .mobility, .regeneration: .blue
        case .termin, .sonstiges: .gray
        default: .accentColor
        }
    }
}

struct EventEditorView: View {
    @Environment(AppStore.self) private var store
    @Environment(\.dismiss) private var dismiss
    @State var event: CalendarEvent
    @State private var confirmDelete = false

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    Picker("Art", selection: $event.kind) { ForEach(EventKind.allCases) { Text($0.label).tag($0) } }
                    TextField("Titel", text: $event.title)
                    DatePicker("Beginn", selection: $event.start)
                    Stepper("Dauer: \(event.durationMinutes) min", value: $event.durationMinutes, in: 5...300, step: 5)
                    Picker("Intensität", selection: $event.intensity) { ForEach(Intensity.allCases) { Text($0.label).tag($0) } }
                    if event.kind == .spiel { Toggle("Wichtiges Spiel", isOn: $event.important) }
                }
                if event.kind == .krafttraining || event.kind == .torhuetertraining || event.kind == .regeneration {
                    Section("Einheit") {
                        Picker("Vorlage", selection: $event.templateID) {
                            Text("Keine").tag(String?.none)
                            ForEach(store.catalog.sortedTemplates) { Text($0.name).tag(String?.some($0.id)) }
                        }
                    }
                }
                if event.kind == .mobility || event.kind == .regeneration {
                    Section("Mobility-Routine") {
                        Picker("Routine", selection: $event.mobilityRoutineID) {
                            Text("Keine").tag(String?.none)
                            ForEach(store.catalog.sortedRoutines) { Text($0.name).tag(String?.some($0.id)) }
                        }
                    }
                }
                Section {
                    Toggle("Fixieren (keine automatischen Änderungen)", isOn: $event.locked)
                    LabeledContent("Quelle", value: event.source.label)
                    if let reason = event.autoReason { Text(reason).font(.caption).foregroundStyle(.secondary) }
                }
                Section("Notizen") { TextField("Optional", text: $event.notes, axis: .vertical) }
                if store.data.events.contains(where: { $0.id == event.id }) {
                    Section { Button("Eintrag löschen", role: .destructive) { confirmDelete = true } }
                }
            }
            .navigationTitle("Eintrag")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Abbrechen") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) { Button("Speichern") { store.saveEvent(event); dismiss() } }
            }
            .onChange(of: event.kind) { old, new in
                if event.title.isEmpty || event.title == old.label { event.title = new.label }
            }
            .confirmationDialog("Eintrag löschen?", isPresented: $confirmDelete) {
                Button("Löschen", role: .destructive) { store.deleteEvent(event); dismiss() }
            }
        }
    }
}

struct PlanChangesView: View {
    @Environment(AppStore.self) private var store
    @Environment(\.dismiss) private var dismiss
    var body: some View {
        NavigationStack {
            List {
                if store.data.planChanges.isEmpty { Text("Noch keine automatischen Änderungen.").foregroundStyle(.secondary) }
                ForEach(store.data.planChanges) { c in
                    VStack(alignment: .leading, spacing: 4) {
                        HStack {
                            Text(c.action.label).font(.caption.weight(.bold)).foregroundStyle(.tint)
                            Spacer()
                            Text(c.date, format: .dateTime.day().month().hour().minute()).font(.caption2).foregroundStyle(.secondary)
                        }
                        Text(c.summary).font(.subheadline)
                        Text(c.reason).font(.caption).foregroundStyle(.secondary)
                        Button("Rückgängig machen") { store.undo(c) }.font(.caption).buttonStyle(.bordered)
                    }
                }
            }
            .navigationTitle("Änderungsprotokoll")
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Fertig") { dismiss() } } }
        }
    }
}
