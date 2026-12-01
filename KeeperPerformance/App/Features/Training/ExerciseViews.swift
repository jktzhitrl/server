import SwiftUI
import PhotosUI
import AVKit
import UniformTypeIdentifiers
import KeeperCore

struct ExerciseLibraryView: View {
    @Environment(AppStore.self) private var store
    @State private var search = ""
    @State private var category: ExerciseCategory?
    @State private var muscle: MuscleGroup?
    @State private var onlyAvailable = false
    @State private var onlyFavorites = false
    @State private var creating: Exercise?

    var body: some View {
        let available = store.profile?.availableEquipment(at: .ueberall) ?? Equipment.alwaysAvailable
        let list = store.catalog.sortedExercises.filter { ex in
            (search.isEmpty || ex.name.localizedCaseInsensitiveContains(search) || ex.keeperBenefit.localizedCaseInsensitiveContains(search))
                && (category == nil || ex.category == category)
                && (muscle == nil || ex.allMuscles.contains(muscle!))
                && (!onlyAvailable || ex.isPossible(with: available))
                && (!onlyFavorites || store.data.favoriteExerciseIDs.contains(ex.id))
        }
        List {
            Section {
                TextField("Übung suchen", text: $search)
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack {
                        Menu(category?.label ?? "Kategorie") {
                            Button("Alle") { category = nil }
                            ForEach(ExerciseCategory.allCases) { c in Button(c.label) { category = c } }
                        }.buttonStyle(.bordered)
                        Menu(muscle?.label ?? "Muskelgruppe") {
                            Button("Alle") { muscle = nil }
                            ForEach(MuscleGroup.allCases) { m in Button(m.label) { muscle = m } }
                        }.buttonStyle(.bordered)
                        Toggle("Meine Geräte", isOn: $onlyAvailable).toggleStyle(.button)
                        Toggle("Favoriten", isOn: $onlyFavorites).toggleStyle(.button)
                    }
                }
                Button("Eigene Übung erstellen", systemImage: "plus.circle") { creating = blankExercise() }
            }
            Section("\(list.count) Übungen") {
                ForEach(list) { ex in
                    NavigationLink { ExerciseDetailView(exerciseID: ex.id) } label: {
                        HStack(spacing: 12) {
                            ExerciseIllustration(exercise: ex, size: 44)
                            VStack(alignment: .leading, spacing: 2) {
                                HStack(spacing: 4) {
                                    Text(ex.name).font(.subheadline.weight(.semibold))
                                    if store.data.favoriteExerciseIDs.contains(ex.id) { Image(systemName: "star.fill").font(.caption2).foregroundStyle(.yellow) }
                                }
                                Text("\(ex.category.label) · \(ex.primaryMuscles.map(\.label).joined(separator: ", "))")
                                    .font(.caption).foregroundStyle(.secondary).lineLimit(1)
                            }
                        }
                    }
                }
            }
        }
        .sheet(item: $creating) { ExerciseEditorView(exercise: $0) }
    }

    private func blankExercise() -> Exercise {
        Exercise(id: "custom-ex-\(UUID().uuidString)", name: "", category: .kraft, measure: .gewichtWiederholungen,
                 instructions: [""], primaryMuscles: [.ganzkoerper], equipment: [.keine], difficulty: 1, recommendedSets: 3,
                 recommendedReps: "8–10", commonMistakes: [], safetyNotes: [], keeperBenefit: "", goals: [], isCustom: true)
    }
}

struct ExerciseDetailView: View {
    @Environment(AppStore.self) private var store
    var exerciseID: String
    @State private var editing: Exercise?
    @State private var photoItem: PhotosPickerItem?

    var body: some View {
        if let ex = store.catalog.exercises[exerciseID] {
            List {
                Section {
                    VStack(spacing: 12) {
                        ExerciseMediaView(exercise: ex)
                        PhotosPicker(selection: $photoItem, matching: .any(of: [.images, .videos])) {
                            Label(ex.userMediaFile == nil ? "Eigenes Foto/Video hinzufügen" : "Foto/Video ersetzen", systemImage: "camera")
                                .font(.caption)
                        }
                    }.frame(maxWidth: .infinity)
                } footer: {
                    Text("Es werden nur eigene Medien gespeichert. Tipp: Lass dich bei der korrekten Ausführung filmen oder fotografieren.")
                }
                Section("Ausführung") {
                    ForEach(Array(ex.instructions.enumerated()), id: \.offset) { i, step in
                        HStack(alignment: .top) {
                            Text("\(i + 1)").font(.caption.bold()).frame(width: 22, height: 22).background(Color.accentColor, in: Circle()).foregroundStyle(.black)
                            Text(step).font(.subheadline)
                        }
                    }
                }
                Section("Nutzen für Torhüter") { Text(ex.keeperBenefit).font(.subheadline) }
                Section("Empfehlung") {
                    LabeledContent("Sätze × Wdh.", value: "\(ex.recommendedSets) × \(ex.recommendedReps)")
                    LabeledContent("Pause", value: "\(ex.defaultRestSeconds) s")
                    LabeledContent("Schwierigkeit", value: String(repeating: "●", count: ex.difficulty) + String(repeating: "○", count: 3 - ex.difficulty))
                    LabeledContent("Muskeln", value: ex.allMuscles.map(\.label).joined(separator: ", "))
                    LabeledContent("Geräte", value: ex.equipment.map(\.label).joined(separator: ", "))
                }
                if !ex.commonMistakes.isEmpty {
                    Section("Häufige Fehler") { ForEach(ex.commonMistakes, id: \.self) { Label($0, systemImage: "xmark.circle").font(.subheadline) } }
                }
                if !ex.safetyNotes.isEmpty {
                    Section("Sicherheit") { ForEach(ex.safetyNotes, id: \.self) { Label($0, systemImage: "exclamationmark.shield").font(.subheadline) } }
                }
                let variants = [ex.easierVariantID.map { ("Leichter", $0) }, ex.harderVariantID.map { ("Schwerer", $0) }].compactMap { $0 }
                if !variants.isEmpty {
                    Section("Varianten") {
                        ForEach(Array(variants.enumerated()), id: \.offset) { entry in
                            if let v = store.catalog.exercises[entry.element.1] {
                                NavigationLink { ExerciseDetailView(exerciseID: v.id) } label: { LabeledContent(entry.element.0, value: v.name) }
                            }
                        }
                    }
                }
                let alts = store.catalog.alternatives(for: ex)
                if !alts.isEmpty {
                    Section("Alternativen") {
                        ForEach(alts) { a in NavigationLink(a.name) { ExerciseDetailView(exerciseID: a.id) } }
                    }
                }
                let records = RecordTracker.records(from: store.data.sessions).filter { $0.exerciseID == ex.id }
                if !records.isEmpty {
                    Section("Persönliche Rekorde") {
                        ForEach(records) { r in LabeledContent(r.kind.label, value: r.detail) }
                    }
                }
            }
            .navigationTitle(ex.name)
            .toolbar {
                ToolbarItemGroup(placement: .primaryAction) {
                    Button { store.toggleFavorite(exercise: ex.id) } label: {
                        Image(systemName: store.data.favoriteExerciseIDs.contains(ex.id) ? "star.fill" : "star")
                    }
                    Button("Bearbeiten") { editing = ex }
                }
            }
            .sheet(item: $editing) { ExerciseEditorView(exercise: $0) }
            .onChange(of: photoItem) { _, item in
                guard let item else { return }
                Task {
                    let isVideo = item.supportedContentTypes.contains { $0.conforms(to: .movie) }
                    if let data = try? await item.loadTransferable(type: Data.self),
                       let name = try? MediaStore.save(data, ext: isVideo ? "mov" : "jpg") {
                        var e = ex
                        if let old = e.userMediaFile { MediaStore.delete(old) }
                        e.userMediaFile = name
                        store.saveExercise(e)
                    }
                    photoItem = nil
                }
            }
        } else {
            ContentUnavailableView("Übung nicht gefunden", systemImage: "questionmark")
        }
    }
}

struct ExerciseMediaView: View {
    var exercise: Exercise
    var body: some View {
        if let file = exercise.userMediaFile, file.hasSuffix(".mov") {
            VideoPlayer(player: AVPlayer(url: MediaStore.url(file))).frame(height: 220).clipShape(RoundedRectangle(cornerRadius: 12))
        } else {
            ExerciseIllustration(exercise: exercise, size: 140)
        }
    }
}

struct ExerciseEditorView: View {
    @Environment(AppStore.self) private var store
    @Environment(\.dismiss) private var dismiss
    @State var exercise: Exercise

    var body: some View {
        NavigationStack {
            Form {
                Section("Grunddaten") {
                    TextField("Name", text: $exercise.name)
                    Picker("Kategorie", selection: $exercise.category) { ForEach(ExerciseCategory.allCases) { Text($0.label).tag($0) } }
                    Picker("Messung", selection: $exercise.measure) {
                        Text("Gewicht × Wdh.").tag(ExerciseMeasure.gewichtWiederholungen)
                        Text("Wiederholungen").tag(ExerciseMeasure.wiederholungen)
                        Text("Zeit").tag(ExerciseMeasure.zeit)
                        Text("Distanz").tag(ExerciseMeasure.distanz)
                    }
                    Stepper("Schwierigkeit: \(exercise.difficulty)/3", value: $exercise.difficulty, in: 1...3)
                    Stepper("Empfohlene Sätze: \(exercise.recommendedSets)", value: $exercise.recommendedSets, in: 1...10)
                    HStack { Text("Wiederholungen"); TextField("8–10", text: $exercise.recommendedReps).multilineTextAlignment(.trailing) }
                    Stepper("Pause: \(exercise.defaultRestSeconds) s", value: $exercise.defaultRestSeconds, in: 0...300, step: 15)
                    Toggle("Pro Seite", isOn: $exercise.perSide)
                    Stepper("Gewichtsschritt: \(String(format: "%g", locale: .keeper, exercise.weightIncrementKg)) kg", value: $exercise.weightIncrementKg, in: 0.5...10, step: 0.5)
                }
                Section("Anleitung (ein Schritt pro Zeile)") {
                    TextField("Schritte", text: lines($exercise.instructions), axis: .vertical).lineLimit(4...12)
                }
                Section("Nutzen für Torhüter") { TextField("Nutzen", text: $exercise.keeperBenefit, axis: .vertical) }
                Section("Häufige Fehler (pro Zeile)") { TextField("Fehler", text: lines($exercise.commonMistakes), axis: .vertical) }
                Section("Sicherheitshinweise (pro Zeile)") { TextField("Hinweise", text: lines($exercise.safetyNotes), axis: .vertical) }
                Section("Muskelgruppen") {
                    ForEach(MuscleGroup.allCases) { m in
                        Toggle(m.label, isOn: Binding(get: { exercise.primaryMuscles.contains(m) },
                                                      set: { if $0 { exercise.primaryMuscles.append(m) } else { exercise.primaryMuscles.removeAll { $0 == m } } }))
                    }
                }
                Section("Geräte") {
                    ForEach(Equipment.allCases) { e in
                        Toggle(e.label, isOn: Binding(get: { exercise.equipment.contains(e) },
                                                      set: { if $0 { exercise.equipment.append(e) } else { exercise.equipment.removeAll { $0 == e } } }))
                    }
                }
                if !exercise.isCustom && store.data.customExercises.contains(where: { $0.id == exercise.id }) {
                    Button("Original wiederherstellen", role: .destructive) {
                        store.update { $0.customExercises.removeAll { $0.id == exercise.id } }
                        dismiss()
                    }
                }
            }
            .navigationTitle(exercise.name.isEmpty ? "Neue Übung" : exercise.name)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Abbrechen") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Speichern") {
                        exercise.instructions = exercise.instructions.filter { !$0.trimmingCharacters(in: .whitespaces).isEmpty }
                        store.saveExercise(exercise); dismiss()
                    }.disabled(exercise.name.isEmpty)
                }
            }
        }
    }

    private func lines(_ b: Binding<[String]>) -> Binding<String> {
        Binding(get: { b.wrappedValue.joined(separator: "\n") },
                set: { b.wrappedValue = $0.components(separatedBy: "\n") })
    }
}
