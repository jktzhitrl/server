import SwiftUI
import KeeperCore

/// Persönliches Onboarding beim ersten Start. Alle Angaben sind später im Profil änderbar.
struct OnboardingView: View {
    @Environment(AppStore.self) private var store
    @State private var profile = AthleteProfile()
    @State private var step = 0
    private let steps = ["Willkommen", "Körper", "Sport", "Ziele", "Termine", "Zeit & Geräte", "Beweglichkeit", "Uhr"]

    var body: some View {
        NavigationStack {
            VStack(spacing: 0) {
                ProgressView(value: Double(step + 1), total: Double(steps.count))
                    .padding(.horizontal).padding(.top, 8)
                Form {
                    switch step {
                    case 0: welcome
                    case 1: ProfileBodySection(profile: $profile)
                    case 2: ProfileSportSection(profile: $profile)
                    case 3: ProfileGoalsSection(profile: $profile)
                    case 4: ProfileScheduleSection(profile: $profile)
                    case 5: ProfileEquipmentSection(profile: $profile)
                    case 6: ProfileMobilitySection(profile: $profile)
                    default: ProfileWatchSection(profile: $profile)
                    }
                }
                HStack(spacing: 12) {
                    if step > 0 {
                        BigButton(title: "Zurück", symbol: "chevron.left", prominent: false) { withAnimation { step -= 1 } }
                    }
                    if step < steps.count - 1 {
                        BigButton(title: "Weiter", symbol: "chevron.right") { withAnimation { step += 1 } }
                    } else {
                        BigButton(title: "Los geht's", symbol: "checkmark") { store.completeOnboarding(profile) }
                    }
                }
                .padding()
            }
            .navigationTitle(steps[step])
            .background(Color.appBackground)
        }
    }

    @ViewBuilder private var welcome: some View {
        Section {
            VStack(alignment: .leading, spacing: 12) {
                Image(systemName: "figure.handball").font(.system(size: 54)).foregroundStyle(.tint)
                Text("Keeper Performance").font(.largeTitle.bold())
                Text("Dein persönliches Trainingszentrum als Handballtorhüter: Kraft, Explosivität, Mobility, Regeneration und Fortschritt an einem Ort.")
                    .foregroundStyle(.secondary)
                Text("Ein paar Fragen, damit Pläne und Empfehlungen zu dir passen. Alles bleibt auf deinem iPhone und ist jederzeit änderbar.")
                    .font(.footnote).foregroundStyle(.secondary)
            }.padding(.vertical, 8)
        }
        Section {
            TextField("Vorname (optional)", text: $profile.name)
        }
        Section {
            Button("Zuerst den Demo-Modus ansehen") { store.setDemoMode(true) }
        } footer: {
            Text("Der Demo-Modus zeigt eindeutig gekennzeichnete Beispieldaten. Du kannst ihn im Profil jederzeit verlassen.")
        }
    }
}

// MARK: - Wiederverwendbare Profil-Abschnitte (Onboarding & Profil bearbeiten)

struct ProfileBodySection: View {
    @Binding var profile: AthleteProfile
    var body: some View {
        Section("Körperdaten") {
            Stepper("Alter: \(profile.age) Jahre", value: $profile.age, in: 12...60)
            HStack {
                Text("Größe")
                Spacer()
                TextField("cm", value: $profile.heightCm, format: .number).keyboardType(.decimalPad)
                    .multilineTextAlignment(.trailing).frame(width: 80)
                Text("cm").foregroundStyle(.secondary)
            }
            HStack {
                Text("Gewicht")
                Spacer()
                TextField("kg", value: $profile.weightKg, format: .number.precision(.fractionLength(0...1))).keyboardType(.decimalPad)
                    .multilineTextAlignment(.trailing).frame(width: 80)
                Text("kg").foregroundStyle(.secondary)
            }
        }
        Section("Gewichtsziel") {
            Picker("Ziel", selection: $profile.weightGoal) {
                ForEach(WeightGoalType.allCases) { Text($0.label).tag($0) }
            }
            Toggle("Zielgewicht festlegen", isOn: Binding(get: { profile.targetWeightKg != nil },
                                                         set: { profile.targetWeightKg = $0 ? profile.weightKg : nil }))
            if profile.targetWeightKg != nil {
                Stepper("Zielgewicht: \(String(format: "%.1f", locale: .keeper, profile.targetWeightKg ?? 0)) kg",
                        value: Binding(get: { profile.targetWeightKg ?? profile.weightKg }, set: { profile.targetWeightKg = $0 }),
                        in: 40...160, step: 0.5)
            }
        }
    }
}

struct ProfileSportSection: View {
    @Binding var profile: AthleteProfile
    var body: some View {
        Section("Trainingsstand") {
            Picker("Niveau", selection: $profile.trainingLevel) {
                ForEach(TrainingLevel.allCases) { Text($0.label).tag($0) }
            }.pickerStyle(.inline).labelsHidden()
        }
        Section("Spielklasse") {
            TextField("z. B. Landesliga, A-Jugend Oberliga", text: $profile.league)
        }
        Section {
            Picker("Saisonphase", selection: $profile.seasonPhase) {
                ForEach(SeasonPhase.allCases) { Text($0.label).tag($0) }
            }
        } header: { Text("Aktuelle Phase") } footer: { Text(profile.seasonPhase.explanation) }
    }
}

struct ProfileGoalsSection: View {
    @Binding var profile: AthleteProfile
    var body: some View {
        Section {
            ForEach(TrainingGoal.allCases) { goal in
                let index = profile.goals.firstIndex(of: goal)
                Button {
                    if let i = index { profile.goals.remove(at: i) } else { profile.goals.append(goal) }
                } label: {
                    HStack {
                        Text(goal.label).foregroundStyle(.primary)
                        Spacer()
                        if let i = index {
                            Text("Priorität \(i + 1)").font(.caption).foregroundStyle(.secondary)
                            Image(systemName: "checkmark.circle.fill").foregroundStyle(.tint)
                        }
                    }
                }
            }
        } header: { Text("Ziele & Prioritäten") } footer: { Text("Die Reihenfolge der Auswahl bestimmt die Priorität.") }
        Section("Persönliche Ziele (frei)") {
            TextField("z. B. Stammtorhüter werden, Sprungkraft +5 cm", text: $profile.personalGoalsText, axis: .vertical)
        }
    }
}

struct ProfileScheduleSection: View {
    @Binding var profile: AthleteProfile
    var body: some View {
        Section {
            ForEach($profile.recurringSessions) { $s in
                VStack(alignment: .leading) {
                    Picker("Art", selection: $s.kind) {
                        ForEach([EventKind.mannschaftstraining, .torhuetertraining, .krafttraining, .termin]) { Text($0.label).tag($0) }
                    }
                    Picker("Tag", selection: $s.weekday) {
                        ForEach(Weekday.mondayFirst) { Text($0.label).tag($0) }
                    }
                    DatePicker("Beginn", selection: timeBinding($s.start), displayedComponents: .hourAndMinute)
                    Stepper("Dauer: \(s.durationMinutes) min", value: $s.durationMinutes, in: 15...240, step: 15)
                }
                .onChange(of: s.kind) { _, kind in
                    s.title = kind.label
                    s.intensity = kind == .termin ? .leicht : .hoch
                }
            }
            .onDelete { profile.recurringSessions.remove(atOffsets: $0) }
            Button("Termin hinzufügen", systemImage: "plus") {
                profile.recurringSessions.append(RecurringSession(kind: .mannschaftstraining, title: "Mannschaftstraining",
                                                                  weekday: .mittwoch, start: TimeOfDay(hour: 19), durationMinutes: 90))
            }
        } header: { Text("Regelmäßige Trainings") } footer: { Text("Mannschafts- und Torhütertrainings werden jede Woche im Kalender eingetragen.") }

        Section {
            WeekdayMultiPicker(selection: $profile.gameDays)
            DatePicker("Übliche Anwurfzeit", selection: timeBinding($profile.defaultGameTime), displayedComponents: .hourAndMinute)
        } header: { Text("Übliche Spieltage") } footer: { Text("Einzelne Spiele kannst du im Kalender verschieben oder löschen.") }
    }
}

struct ProfileEquipmentSection: View {
    @Binding var profile: AthleteProfile
    var body: some View {
        Section("Verfügbare Zeit") {
            Stepper("Pro Einheit: \(profile.availableMinutesPerSession) min", value: $profile.availableMinutesPerSession, in: 15...120, step: 5)
            Stepper("Zusätzliche Einheiten/Woche: \(profile.maxExtraSessionsPerWeek)", value: $profile.maxExtraSessionsPerWeek, in: 0...6)
        }
        Section {
            WeekdayMultiPicker(selection: $profile.preferredTrainingDays)
            DatePicker("Bevorzugte Uhrzeit", selection: timeBinding($profile.preferredTrainingTime), displayedComponents: .hourAndMinute)
        } header: { Text("Bevorzugte Trainingstage") }
        Section("Zugang") {
            Toggle("Fitnessstudio", isOn: $profile.gymAccess)
            Toggle("Sporthalle (außerhalb des Teamtrainings)", isOn: $profile.hallAccess)
        }
        Section {
            ForEach(Equipment.allCases.filter { $0 != .keine && $0 != .wand }) { eq in
                Toggle(eq.label, isOn: Binding(get: { profile.equipment.contains(eq) },
                                               set: { if $0 { profile.equipment.insert(eq) } else { profile.equipment.remove(eq) } }))
            }
        } header: { Text("Geräte zu Hause") } footer: { Text("Geräte im Fitnessstudio bzw. in der Halle werden automatisch berücksichtigt, wenn du dort Zugang hast.") }
    }
}

struct ProfileMobilitySection: View {
    @Binding var profile: AthleteProfile
    @State private var newLimitation = ""
    var body: some View {
        Section {
            Picker("Beweglichkeit", selection: $profile.mobilityLevel) {
                Text("1 – sehr steif").tag(1); Text("2 – eher steif").tag(2); Text("3 – durchschnittlich").tag(3)
                Text("4 – beweglich").tag(4); Text("5 – sehr beweglich").tag(5)
            }
        } header: { Text("Selbsteinschätzung") } footer: { Text("Bei 1–2 plant die App längere Mobility-Routinen ein.") }
        Section {
            ForEach(profile.limitations, id: \.self) { Text($0) }
                .onDelete { profile.limitations.remove(atOffsets: $0) }
            HStack {
                TextField("z. B. Leistenprobleme links", text: $newLimitation)
                Button("Hinzufügen") {
                    let t = newLimitation.trimmingCharacters(in: .whitespaces)
                    if !t.isEmpty { profile.limitations.append(t); newLimitation = "" }
                }
            }
        } header: { Text("Körperliche Einschränkungen") } footer: {
            Text("Diese Angaben dienen nur der Trainingsplanung. Bei Beschwerden bitte ärztlich oder physiotherapeutisch abklären lassen.")
        }
    }
}

struct ProfileWatchSection: View {
    @Binding var profile: AthleteProfile
    var body: some View {
        Section {
            TextField("z. B. Forerunner 265, Fenix 8", text: $profile.garminModel)
        } header: { Text("Garmin-Uhrenmodell") } footer: {
            Text("Gesundheitsdaten kommen über Apple Health (sofort nutzbar) oder optional direkt über Garmin Connect (erfordert einen freigeschalteten Garmin-Developer-Zugang). Einrichtung später unter Profil → Verbindungen.")
        }
        Section("Ernährung") {
            Picker("Ernährungsbereich", selection: $profile.nutritionMode) {
                ForEach(NutritionMode.allCases) { Text($0.label).tag($0) }
            }
        }
    }
}

struct WeekdayMultiPicker: View {
    @Binding var selection: Set<Weekday>
    var body: some View {
        HStack(spacing: 6) {
            ForEach(Weekday.mondayFirst) { d in
                Button {
                    if selection.contains(d) { selection.remove(d) } else { selection.insert(d) }
                } label: {
                    Text(d.short).font(.subheadline.weight(.semibold)).frame(maxWidth: .infinity, minHeight: 38)
                        .background(selection.contains(d) ? Color.accentColor : Color.secondary.opacity(0.15), in: RoundedRectangle(cornerRadius: 8))
                        .foregroundStyle(selection.contains(d) ? Color.black : Color.primary)
                }.buttonStyle(.plain)
            }
        }
    }
}

/// Bindet eine `TimeOfDay` an einen DatePicker.
func timeBinding(_ t: Binding<TimeOfDay>) -> Binding<Date> {
    Binding(get: { t.wrappedValue.on(Date()) },
            set: { let c = Calendar.keeper.dateComponents([.hour, .minute], from: $0)
                   t.wrappedValue = TimeOfDay(hour: c.hour ?? 0, minute: c.minute ?? 0) })
}
