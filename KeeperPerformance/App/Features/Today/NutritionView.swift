import SwiftUI
import KeeperCore

struct NutritionView: View {
    @Environment(AppStore.self) private var store
    @Environment(\.dismiss) private var dismiss
    @State private var showAdd = false
    @State private var tab = 0

    private var mode: NutritionMode { store.profile?.nutritionMode ?? .einfach }
    private var todayFoods: [FoodEntry] { store.data.foods.filter { Calendar.keeper.isDateInToday($0.date) } }
    private var todayWater: Int { store.data.water.filter { Calendar.keeper.isDateInToday($0.date) }.reduce(0) { $0 + $1.milliliters } }

    var body: some View {
        NavigationStack {
            List {
                Picker("", selection: $tab) {
                    Text("Heute").tag(0); Text("Planung").tag(1); Text("Ratgeber").tag(2)
                }.pickerStyle(.segmented).listRowBackground(Color.clear)

                if mode == .aus {
                    Section {
                        Text("Der Ernährungsbereich ist ausgeschaltet.")
                        Button("Einfachen Modus aktivieren") {
                            if var p = store.profile { p.nutritionMode = .einfach; store.saveProfile(p, replan: false) }
                        }
                    }
                } else if tab == 0 {
                    today
                } else if tab == 1 {
                    MealPlanSection()
                } else {
                    guide
                }
            }
            .navigationTitle("Ernährung")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Schließen") { dismiss() } }
                if mode != .aus && tab == 0 { ToolbarItem(placement: .primaryAction) { Button { showAdd = true } label: { Image(systemName: "plus") } } }
            }
            .sheet(isPresented: $showAdd) { AddFoodSheet(detailed: mode == .detailliert) }
        }
    }

    @ViewBuilder private var today: some View {
        let goals = store.data.nutritionGoals
        Section("Wasser") {
            HStack {
                Image(systemName: "drop.fill").foregroundStyle(.cyan)
                Text("\(todayWater) ml").font(.title3.bold()).monospacedDigit()
                if let g = goals { Text("/ \(g.waterMl) ml").foregroundStyle(.secondary) }
            }
            ProgressView(value: Double(todayWater), total: Double(max(goals?.waterMl ?? 3000, 1)))
            HStack {
                ForEach([250, 500, 750], id: \.self) { ml in
                    Button("+\(ml)") { store.update { $0.water.append(WaterEntry(milliliters: ml)) } }.buttonStyle(.bordered)
                }
            }
        }
        if mode == .detailliert, let g = goals {
            let kcal = todayFoods.compactMap(\.kcal).reduce(0, +)
            let p = todayFoods.compactMap(\.proteinG).reduce(0, +)
            let c = todayFoods.compactMap(\.carbsG).reduce(0, +)
            let f = todayFoods.compactMap(\.fatG).reduce(0, +)
            Section("Ziele heute") {
                MacroRow(name: "Kalorien", value: kcal, goal: g.kcal, unit: "kcal")
                MacroRow(name: "Protein", value: p, goal: g.proteinG, unit: "g")
                MacroRow(name: "Kohlenhydrate", value: c, goal: g.carbsG, unit: "g")
                MacroRow(name: "Fett", value: f, goal: g.fatG, unit: "g")
            }
        } else if mode == .einfach {
            Section {
                let protein = todayFoods.filter(\.hasProteinSource).count
                let veg = todayFoods.filter(\.hasVegetables).count
                Label("\(protein) Mahlzeiten mit Proteinquelle (Ziel: 3–5)", systemImage: protein >= 3 ? "checkmark.circle.fill" : "circle")
                Label("\(veg) Mahlzeiten mit Gemüse/Obst (Ziel: 3+)", systemImage: veg >= 3 ? "checkmark.circle.fill" : "circle")
            } header: { Text("Einfacher Modus") } footer: { Text("Ohne Kalorienzählen: Achte auf regelmäßige Mahlzeiten mit Protein, Gemüse/Obst und Kohlenhydraten rund ums Training.") }
        }
        Section("Mahlzeiten") {
            if todayFoods.isEmpty { Text("Noch nichts eingetragen.").foregroundStyle(.secondary) }
            ForEach(todayFoods) { food in
                VStack(alignment: .leading) {
                    Text(food.name).font(.subheadline.weight(.semibold))
                    Text([food.meal.label, food.kcal.map { "\(Int($0)) kcal" }, food.proteinG.map { "\(Int($0)) g Protein" }]
                        .compactMap { $0 }.joined(separator: " · ")).font(.caption).foregroundStyle(.secondary)
                }
            }
            .onDelete { idx in
                let ids = idx.map { todayFoods[$0].id }
                store.update { $0.foods.removeAll { ids.contains($0.id) } }
            }
        }
        if let g = goals, mode == .detailliert {
            Section {
                Text("Orientierung: \(Int(g.kcal)) kcal, \(Int(g.proteinG)) g Protein. Werte sind Schätzungen und anpassbar.").font(.caption)
                NavigationLink("Ziele anpassen") { NutritionGoalsEditor() }
            }
        }
    }

    @ViewBuilder private var guide: some View {
        Section("Spieltag") {
            ForEach(Array(NutritionCalculator.gameDayGuide.enumerated()), id: \.offset) { entry in
                VStack(alignment: .leading) { Text(entry.element.0).font(.subheadline.weight(.semibold)); Text(entry.element.1).font(.caption) }
            }
        }
        Section("Rund ums Training") {
            ForEach(Array(NutritionCalculator.trainingGuide.enumerated()), id: \.offset) { entry in
                VStack(alignment: .leading) { Text(entry.element.0).font(.subheadline.weight(.semibold)); Text(entry.element.1).font(.caption) }
            }
        }
        Section { Text("Allgemeine Hinweise für gesunde Sportler. Keine individuelle Ernährungsberatung.").font(.caption).foregroundStyle(.secondary) }
    }
}

struct MacroRow: View {
    var name: String
    var value: Double
    var goal: Double
    var unit: String
    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack { Text(name); Spacer(); Text("\(Int(value)) / \(Int(goal)) \(unit)").monospacedDigit().font(.subheadline) }
            ProgressView(value: min(value, goal), total: max(goal, 1))
        }
    }
}

struct AddFoodSheet: View {
    @Environment(AppStore.self) private var store
    @Environment(\.dismiss) private var dismiss
    var detailed: Bool
    @State private var entry = FoodEntry(meal: .mittagessen, name: "")

    var body: some View {
        NavigationStack {
            Form {
                TextField("Was hast du gegessen?", text: $entry.name)
                Picker("Mahlzeit", selection: $entry.meal) { ForEach(MealType.allCases) { Text($0.label).tag($0) } }
                if detailed {
                    Section("Nährwerte (optional)") {
                        numberField("kcal", $entry.kcal)
                        numberField("Protein (g)", $entry.proteinG)
                        numberField("Kohlenhydrate (g)", $entry.carbsG)
                        numberField("Fett (g)", $entry.fatG)
                    }
                }
                Section {
                    Toggle("Enthält Proteinquelle", isOn: $entry.hasProteinSource)
                    Toggle("Enthält Gemüse/Obst", isOn: $entry.hasVegetables)
                }
            }
            .navigationTitle("Mahlzeit")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Abbrechen") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Speichern") { entry.date = Date(); store.update { $0.foods.append(entry) }; dismiss() }
                        .disabled(entry.name.isEmpty)
                }
            }
        }
    }

    private func numberField(_ title: String, _ value: Binding<Double?>) -> some View {
        HStack {
            Text(title)
            Spacer()
            TextField("–", value: value, format: .number).keyboardType(.decimalPad).multilineTextAlignment(.trailing).frame(width: 90)
        }
    }
}

struct MealPlanSection: View {
    @Environment(AppStore.self) private var store
    @State private var day: Weekday = Weekday.of(Date())
    @State private var meal: MealType = .mittagessen
    @State private var text = ""
    var body: some View {
        Section("Neue Planung") {
            Picker("Tag", selection: $day) { ForEach(Weekday.mondayFirst) { Text($0.label).tag($0) } }
            Picker("Mahlzeit", selection: $meal) { ForEach(MealType.allCases) { Text($0.label).tag($0) } }
            TextField("z. B. Reis mit Hähnchen und Gemüse", text: $text)
            Button("Hinzufügen") {
                store.update { $0.mealPlan.append(PlannedMeal(weekday: day, meal: meal, description: text)) }
                text = ""
            }.disabled(text.isEmpty)
        }
        ForEach(Weekday.mondayFirst) { wd in
            let meals = store.data.mealPlan.filter { $0.weekday == wd }
            if !meals.isEmpty {
                Section(wd.label) {
                    ForEach(meals) { m in
                        VStack(alignment: .leading) { Text(m.meal.label).font(.caption).foregroundStyle(.secondary); Text(m.description) }
                    }
                    .onDelete { idx in
                        let ids = idx.map { meals[$0].id }
                        store.update { $0.mealPlan.removeAll { ids.contains($0.id) } }
                    }
                }
            }
        }
    }
}

struct NutritionGoalsEditor: View {
    @Environment(AppStore.self) private var store
    @State private var goals = NutritionGoals(kcal: 2800, proteinG: 150, carbsG: 350, fatG: 85, waterMl: 3000)
    var body: some View {
        Form {
            Stepper("Kalorien: \(Int(goals.kcal))", value: $goals.kcal, in: 1200...6000, step: 50)
            Stepper("Protein: \(Int(goals.proteinG)) g", value: $goals.proteinG, in: 40...300, step: 5)
            Stepper("Kohlenhydrate: \(Int(goals.carbsG)) g", value: $goals.carbsG, in: 50...800, step: 10)
            Stepper("Fett: \(Int(goals.fatG)) g", value: $goals.fatG, in: 20...250, step: 5)
            Stepper("Wasser: \(goals.waterMl) ml", value: $goals.waterMl, in: 1000...6000, step: 250)
            Button("Aus Profil neu berechnen") {
                if let p = store.profile { goals = NutritionCalculator.suggestedGoals(profile: p, trainingDaysPerWeek: 5) }
            }
        }
        .navigationTitle("Ernährungsziele")
        .onAppear { if let g = store.data.nutritionGoals { goals = g } }
        .onDisappear { let g = goals; store.update { $0.nutritionGoals = g } }
    }
}
