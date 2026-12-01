import SwiftUI
import UniformTypeIdentifiers
import UIKit
import KeeperCore

struct ProfileView: View {
    @Environment(AppStore.self) private var store

    var body: some View {
        NavigationStack {
            List {
                if let p = store.profile {
                    Section {
                        HStack(spacing: 14) {
                            Image(systemName: "figure.handball").font(.largeTitle).foregroundStyle(.tint)
                            VStack(alignment: .leading) {
                                Text(p.name.isEmpty ? "Torhüter" : p.name).font(.title3.bold())
                                Text("\(p.age) J · \(Int(p.heightCm)) cm · \(String(format: "%.1f", locale: .keeper, store.latest(.gewicht)?.value ?? p.weightKg)) kg")
                                    .font(.subheadline).foregroundStyle(.secondary)
                                Text("\(p.league.isEmpty ? "Spielklasse k. A." : p.league) · \(p.seasonPhase.label)").font(.caption).foregroundStyle(.secondary)
                            }
                        }
                    }
                }
                Section("Sportlerprofil") {
                    NavigationLink("Körper & Gewichtsziel") { ProfileEditor(title: "Körper") { ProfileBodySection(profile: $0) } }
                    NavigationLink("Trainingsstand & Saisonphase") { ProfileEditor(title: "Sport") { ProfileSportSection(profile: $0) } }
                    NavigationLink("Ziele & Prioritäten") { ProfileEditor(title: "Ziele") { ProfileGoalsSection(profile: $0) } }
                    NavigationLink("Trainings & Spieltage") { ProfileEditor(title: "Termine") { ProfileScheduleSection(profile: $0) } }
                    NavigationLink("Zeit, Orte & Geräte") { ProfileEditor(title: "Zeit & Geräte") { ProfileEquipmentSection(profile: $0) } }
                    NavigationLink("Beweglichkeit & Einschränkungen") { ProfileEditor(title: "Beweglichkeit") { ProfileMobilitySection(profile: $0) } }
                    NavigationLink("Uhr & Ernährung") { ProfileEditor(title: "Uhr & Ernährung") { ProfileWatchSection(profile: $0) } }
                }
                Section("App") {
                    NavigationLink { ConnectionsView() } label: { Label("Verbindungen (Health, Garmin)", systemImage: "antenna.radiowaves.left.and.right") }
                    NavigationLink { AppearanceView() } label: { Label("Darstellung", systemImage: "paintpalette") }
                    NavigationLink { TrainingSettingsView() } label: { Label("Trainingsmodus", systemImage: "timer") }
                    NavigationLink { AICoachSettingsView() } label: { Label("KI-Coach", systemImage: "sparkles") }
                    NavigationLink { PrivacyView() } label: { Label("Daten & Datenschutz", systemImage: "lock.shield") }
                    NavigationLink { AboutView() } label: { Label("Über & Hinweise", systemImage: "info.circle") }
                }
                Section {
                    Toggle("Demo-Modus", isOn: Binding(get: { store.isDemo }, set: { store.setDemoMode($0) }))
                } footer: {
                    Text("Zeigt eindeutig gekennzeichnete Beispieldaten. Deine echten Daten bleiben getrennt gespeichert und werden beim Verlassen wiederhergestellt.")
                }
            }
            .navigationTitle("Profil")
        }
    }
}

/// Bearbeitet einen Profilabschnitt und speichert beim Verlassen (Plan wird bei Bedarf neu berechnet).
struct ProfileEditor<Content: View>: View {
    @Environment(AppStore.self) private var store
    var title: String
    @ViewBuilder var content: (Binding<AthleteProfile>) -> Content
    @State private var draft = AthleteProfile()
    @State private var loaded = false

    var body: some View {
        Form { content($draft) }
            .navigationTitle(title)
            .onAppear { if !loaded, let p = store.profile { draft = p; loaded = true } }
            .onDisappear { if loaded && draft != store.profile { store.saveProfile(draft) } }
    }
}

// MARK: - Verbindungen

struct ConnectionsView: View {
    @Environment(AppStore.self) private var store
    @State private var busy = false
    @State private var message: String?

    var body: some View {
        List {
            Section {
                let s = store.status(for: .appleHealth)
                StatusRow(status: s)
                Toggle("Apple Health verwenden", isOn: Binding(get: { store.data.settings.healthKitEnabled }, set: { on in
                    store.update { $0.settings.healthKitEnabled = on }
                    if on { Task { do { try await store.health.requestAuthorization(); await store.syncHealth() } catch { message = error.localizedDescription } } }
                }))
                Toggle("Trainings & Gewicht in Health speichern", isOn: Binding(get: { store.data.settings.writeWorkoutsToHealth },
                                                                               set: { v in store.update { $0.settings.writeWorkoutsToHealth = v } }))
                Button("Jetzt synchronisieren") { Task { busy = true; await store.syncHealth(); busy = false } }.disabled(!store.data.settings.healthKitEnabled || busy)
            } header: { Text("Apple Health") } footer: {
                Text("Empfohlen: In der Garmin-Connect-App unter Einstellungen → Verbundene Apps → Apple Health die Freigabe aktivieren. Dann gelangen u. a. Schritte, Herzfrequenz, Ruhepuls, Schlaf und Gewicht über Apple Health in Keeper. Body Battery, Garmin-Stress und Trainingsbereitschaft teilt Garmin nicht mit Apple Health.")
            }

            Section {
                let g = store.status(for: .garmin)
                StatusRow(status: g)
                TextField("https://dein-relay.example.com", text: Binding(get: { store.data.settings.garminRelayURL },
                                                                         set: { v in store.update { $0.settings.garminRelayURL = v.trimmingCharacters(in: .whitespaces) } }))
                    .keyboardType(.URL).textInputAutocapitalization(.never).autocorrectionDisabled()
                if store.garmin.isConnected {
                    Button("Jetzt synchronisieren") { Task { busy = true; await store.syncGarmin(); busy = false } }.disabled(busy)
                    Button("Verbindung trennen", role: .destructive) { store.garmin.disconnect() }
                } else {
                    Button("Mit Garmin Connect verbinden") {
                        Task {
                            do { try await store.garmin.connect(relayURL: store.data.settings.garminRelayURL); await store.syncGarmin() }
                            catch { message = error.localizedDescription }
                        }
                    }.disabled(store.data.settings.garminRelayURL.isEmpty)
                }
            } header: { Text("Garmin Connect (offizielle API)") } footer: {
                Text("Die Garmin Health API liefert Daten nur an einen Server des Entwicklers. Dafür brauchst du einen von Garmin freigeschalteten Developer-Zugang und den Keeper-Relay (Anleitung: docs/GARMIN.md). Ohne Relay nutzt Keeper Apple Health.")
            }

            Section("Verfügbarkeit der Messwerte") {
                ForEach(MetricType.allCases) { type in
                    HStack {
                        Image(systemName: type.symbol).frame(width: 24).foregroundStyle(.tint)
                        Text(type.label)
                        Spacer()
                        if let s = store.latest(type) {
                            SourceBadge(source: s.source)
                        } else {
                            Text("nicht verfügbar").font(.caption).foregroundStyle(.secondary)
                        }
                    }
                }
            }
        }
        .navigationTitle("Verbindungen")
        .overlay { if busy { ProgressView() } }
        .alert("Hinweis", isPresented: Binding(get: { message != nil }, set: { if !$0 { message = nil } })) { Button("OK") {} } message: { Text(message ?? "") }
    }
}

struct StatusRow: View {
    var status: SyncStatus
    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack {
                Circle().fill(color).frame(width: 10, height: 10)
                Text(status.state.label).font(.subheadline.weight(.semibold))
                Spacer()
                if let d = status.lastSync { Text(d, format: .relative(presentation: .named)).font(.caption).foregroundStyle(.secondary) }
            }
            if let m = status.message { Text(m).font(.caption).foregroundStyle(.secondary) }
            if !status.deliveredMetrics.isEmpty {
                Text("Geliefert: " + status.deliveredMetrics.map(\.label).joined(separator: ", ")).font(.caption2).foregroundStyle(.secondary)
            }
        }
    }
    private var color: Color {
        switch status.state {
        case .verbunden: .green
        case .fehler: .red
        case .wartetAufFreigabe: .orange
        default: .gray
        }
    }
}

// MARK: - Darstellung & Training

struct AppearanceView: View {
    @Environment(AppStore.self) private var store
    var body: some View {
        Form {
            Picker("Erscheinungsbild", selection: Binding(get: { store.data.settings.appearance }, set: { v in store.update { $0.settings.appearance = v } })) {
                ForEach(AppearanceMode.allCases) { Text($0.label).tag($0) }
            }.pickerStyle(.segmented)
            Section("Akzentfarbe") {
                ForEach(Array(Theme.presetAccents.enumerated()), id: \.offset) { entry in
                    let name = entry.element.0
                    let hex = entry.element.1
                    Button { store.update { $0.settings.accentHex = hex } } label: {
                        HStack {
                            Circle().fill(Color(hex: hex)).frame(width: 24, height: 24)
                            Text(name).foregroundStyle(.primary)
                            Spacer()
                            if store.data.settings.accentHex == hex { Image(systemName: "checkmark").foregroundStyle(.tint) }
                        }
                    }
                }
                ColorPicker("Eigene Farbe", selection: Binding(get: { Color(hex: store.data.settings.accentHex) }, set: { c in
                    if let hex = c.hexString { store.update { $0.settings.accentHex = hex } }
                }), supportsOpacity: false)
            }
        }
        .navigationTitle("Darstellung")
    }
}

extension Color {
    var hexString: String? {
        let ui = UIColor(self)
        var r: CGFloat = 0, g: CGFloat = 0, b: CGFloat = 0, a: CGFloat = 0
        guard ui.getRed(&r, green: &g, blue: &b, alpha: &a) else { return nil }
        return String(format: "#%02X%02X%02X", locale: .keeper, Int(max(0, min(1, r)) * 255), Int(max(0, min(1, g)) * 255), Int(max(0, min(1, b)) * 255))
    }
}

struct TrainingSettingsView: View {
    @Environment(AppStore.self) private var store
    var body: some View {
        Form {
            Toggle("Pausentimer automatisch starten", isOn: Binding(get: { store.data.settings.autoStartRestTimer }, set: { v in store.update { $0.settings.autoStartRestTimer = v } }))
            Toggle("Ton am Pausenende", isOn: Binding(get: { store.data.settings.restTimerSound }, set: { v in store.update { $0.settings.restTimerSound = v } }))
            Toggle("Vibration", isOn: Binding(get: { store.data.settings.restTimerHaptics }, set: { v in store.update { $0.settings.restTimerHaptics = v } }))
            Section { Text("Während eines Trainings zeigt eine Live Activity Übung, Satz und Pausen-Countdown auf dem Sperrbildschirm (falls in den iOS-Einstellungen erlaubt).").font(.caption) }
        }
        .navigationTitle("Trainingsmodus")
    }
}

// MARK: - KI-Coach

struct AICoachSettingsView: View {
    @Environment(AppStore.self) private var store
    @State private var key = ""
    @State private var hasKey = KeychainStore.read(AICoachClient.keyName) != nil

    var body: some View {
        Form {
            Section {
                Toggle("KI-Coach aktivieren", isOn: Binding(get: { store.data.settings.aiEnabled }, set: { v in store.update { $0.settings.aiEnabled = v } }))
                Toggle("Ich stimme zu, dass zusammengefasste Trainings- und Erholungsdaten an Anthropic (Claude API) gesendet werden",
                       isOn: Binding(get: { store.data.settings.aiConsent }, set: { v in store.update { $0.settings.aiConsent = v } }))
            } footer: {
                Text("Gesendet wird nur, wenn du im Coach „KI-Coach verwenden“ einschaltest: eine kurze Zusammenfassung (Profilkennzahlen ohne Namen, Erholungswerte, Check-in, geplante und letzte Einheiten) und deine Frage. Keine Fotos, keine Rohdaten. Ohne Zustimmung arbeitet der regelbasierte Coach komplett offline.")
            }
            Section {
                if hasKey {
                    Label("API-Schlüssel im Schlüsselbund gespeichert", systemImage: "key.fill")
                    Button("Schlüssel löschen", role: .destructive) { KeychainStore.delete(AICoachClient.keyName); hasKey = false }
                } else {
                    SecureField("API-Schlüssel (console.anthropic.com)", text: $key).textInputAutocapitalization(.never)
                    Button("Sicher speichern") { KeychainStore.save(key.trimmingCharacters(in: .whitespaces), for: AICoachClient.keyName); key = ""; hasKey = true }
                        .disabled(key.count < 10)
                }
            } header: { Text("Eigener API-Schlüssel") } footer: {
                Text("Kosten entstehen nur pro Anfrage (nutzungsbasiert, kein Abo). Der Schlüssel wird ausschließlich im iOS-Schlüsselbund dieses Geräts gespeichert und ist nicht im Export enthalten.")
            }
        }
        .navigationTitle("KI-Coach")
    }
}

// MARK: - Datenschutz

struct PrivacyView: View {
    @Environment(AppStore.self) private var store
    @State private var exportURLs: [URL] = []
    @State private var importing = false
    @State private var confirmDelete = false
    @State private var message: String?

    var body: some View {
        List {
            Section {
                Button("Export vorbereiten (JSON + CSV)", systemImage: "square.and.arrow.up") { prepareExport() }
                if !exportURLs.isEmpty {
                    ShareLink(items: exportURLs) { Label("\(exportURLs.count) Dateien teilen/sichern", systemImage: "square.and.arrow.up.on.square") }
                }
                Button("JSON-Backup importieren", systemImage: "square.and.arrow.down") { importing = true }
            } header: { Text("Export & Backup") } footer: {
                Text("Die JSON-Datei enthält alle Daten und kann wieder importiert werden – ideal als Backup in iCloud Drive oder Dateien. CSV-Dateien lassen sich in Excel/Numbers öffnen. API-Schlüssel und Fotos sind nicht enthalten.")
            }
            Section {
                Text("• Alle Daten werden lokal auf deinem iPhone gespeichert (Dateischutz von iOS).\n• Keine Werbung, kein Tracking, keine Weitergabe an Dritte.\n• Gesundheitsdaten aus Apple Health verlassen das Gerät nicht.\n• Der optionale KI-Coach sendet nur nach deiner ausdrücklichen Zustimmung eine Zusammenfassung an Anthropic.\n• Garmin-Daten laufen ausschließlich über deinen eigenen Relay-Server.")
                    .font(.caption)
            } header: { Text("Datenschutz") }
            Section {
                Button("Alle Daten unwiderruflich löschen", role: .destructive) { confirmDelete = true }
            } footer: { Text("Löscht Profil, Trainings, Messwerte, Fotos, Einstellungen und gespeicherte Schlüssel. Daten in Apple Health bleiben unberührt.") }
        }
        .navigationTitle("Daten & Datenschutz")
        .fileImporter(isPresented: $importing, allowedContentTypes: [.json]) { result in
            do {
                let url = try result.get()
                let access = url.startAccessingSecurityScopedResource()
                defer { if access { url.stopAccessingSecurityScopedResource() } }
                let imported = try DataExporter.importJSON(Data(contentsOf: url))
                store.importData(imported)
                message = "Import erfolgreich."
            } catch { message = "Import fehlgeschlagen: \(error.localizedDescription)" }
        }
        .confirmationDialog("Wirklich alle Daten löschen?", isPresented: $confirmDelete, titleVisibility: .visible) {
            Button("Endgültig löschen", role: .destructive) { store.deleteAllData() }
        }
        .alert("Hinweis", isPresented: Binding(get: { message != nil }, set: { if !$0 { message = nil } })) { Button("OK") {} } message: { Text(message ?? "") }
    }

    private func prepareExport() {
        do {
            let dir = FileManager.default.temporaryDirectory.appendingPathComponent("KeeperExport", isDirectory: true)
            try? FileManager.default.removeItem(at: dir)
            try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
            let stamp = Date().formatted(.iso8601.year().month().day())
            var urls: [URL] = []
            let json = dir.appendingPathComponent("keeper-backup-\(stamp).json")
            try DataExporter.json(store.data).write(to: json)
            urls.append(json)
            for (name, content) in DataExporter.csvFiles(store.data, exercises: store.catalog.exercises).sorted(by: { $0.key < $1.key }) {
                let url = dir.appendingPathComponent(name)
                try Data(("\u{FEFF}" + content).utf8).write(to: url)   // BOM für korrekte Umlaute in Excel
                urls.append(url)
            }
            exportURLs = urls
        } catch { message = "Export fehlgeschlagen: \(error.localizedDescription)" }
    }
}

struct AboutView: View {
    var body: some View {
        List {
            Section("Keeper Performance") {
                LabeledContent("Version", value: Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "1.0")
                Text("Persönliche Trainings-App für Handballtorhüter. Übungstexte und Illustrationen sind eigene Inhalte; eigene Fotos/Videos können je Übung ergänzt werden.")
                    .font(.caption)
            }
            Section("Wichtiger Hinweis") {
                Text("Keeper gibt Trainingsempfehlungen auf Basis deiner Angaben und Messwerte. Die App stellt keine Diagnosen und ersetzt keine ärztliche oder physiotherapeutische Beratung. Einzelne Messwerte (z. B. HRV oder Ruhepuls) lassen keine sicheren Rückschlüsse auf Verletzungen oder Erkrankungen zu. Bei Schmerzen, Unwohlsein oder Unsicherheit bitte medizinisch abklären lassen.")
                    .font(.caption)
            }
            Section("Methoden") {
                Text("• Erholung: gewichtete Kombination aus Check-in, HRV und Ruhepuls relativ zu deiner Basislinie (28 Tage), Schlaf, Body Battery und Belastungsverhältnis (akut 7 Tage / chronisch 28 Tage).\n• Belastung: Session-RPE × Dauer (Foster).\n• Progression: doppelte Progression mit RPE/RIR; bei Beschwerden keine Steigerung.\n• 1RM: Epley-Formel (Schätzung).\n• Planung: keine intensiven Kraft-/Sprungeinheiten am Spieltag, am Vortag und am Tag danach.")
                    .font(.caption)
            }
        }
        .navigationTitle("Über")
    }
}
