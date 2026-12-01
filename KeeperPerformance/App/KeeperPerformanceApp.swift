import SwiftUI
import KeeperCore

@main
struct KeeperPerformanceApp: App {
    @State private var store = AppStore()
    @Environment(\.scenePhase) private var scenePhase

    var body: some Scene {
        WindowGroup {
            RootView()
                .environment(store)
                .environment(\.locale, .keeper)
                .tint(Color.accent(hex: store.data.settings.accentHex))
                .preferredColorScheme(colorScheme)
                .task {
                    // Startargumente für automatisierte Screenshots/Tests: -KeeperDemo, -KeeperTab <name>
                    if ProcessInfo.processInfo.arguments.contains("-KeeperDemo") && !store.isDemo { store.setDemoMode(true) }
                    await store.syncAll()
                }
        }
        .onChange(of: scenePhase) { _, phase in
            if phase == .active { Task { await store.syncAll() } }
        }
    }

    private var colorScheme: ColorScheme? {
        switch store.data.settings.appearance {
        case .system: nil
        case .hell: .light
        case .dunkel: .dark
        }
    }
}

enum AppTab: String, Hashable { case heute, training, kalender, fortschritt, profil }

struct RootView: View {
    @Environment(AppStore.self) private var store
    @State private var tab: AppTab = RootView.initialTab
    @State private var showWorkout = false

    static var initialTab: AppTab {
        let args = ProcessInfo.processInfo.arguments
        guard let i = args.firstIndex(of: "-KeeperTab"), i + 1 < args.count else { return .heute }
        return AppTab(rawValue: args[i + 1]) ?? .heute
    }

    var body: some View {
        if store.profile == nil {
            OnboardingView()
        } else {
            VStack(spacing: 0) {
                if store.isDemo { DemoBanner() }
                TabView(selection: $tab) {
                    TodayView(showWorkout: $showWorkout)
                        .tabItem { Label("Heute", systemImage: "sun.max.fill") }.tag(AppTab.heute)
                    TrainingHubView(showWorkout: $showWorkout)
                        .tabItem { Label("Training", systemImage: "dumbbell.fill") }.tag(AppTab.training)
                    CalendarScreen(showWorkout: $showWorkout)
                        .tabItem { Label("Kalender", systemImage: "calendar") }.tag(AppTab.kalender)
                    ProgressHubView()
                        .tabItem { Label("Fortschritt", systemImage: "chart.xyaxis.line") }.tag(AppTab.fortschritt)
                    ProfileView()
                        .tabItem { Label("Profil", systemImage: "person.crop.circle") }.tag(AppTab.profil)
                }
            }
            .fullScreenCover(isPresented: $showWorkout) {
                if let id = store.activeSessionID {
                    WorkoutPlayerView(sessionID: id)
                }
            }
            .safeAreaInset(edge: .bottom) {
                if let s = store.activeSession, !showWorkout {
                    Button { showWorkout = true } label: {
                        HStack {
                            Image(systemName: s.status == .pausiert ? "pause.circle.fill" : "figure.strengthtraining.traditional")
                            VStack(alignment: .leading) {
                                Text(s.name).font(.subheadline.weight(.semibold))
                                Text(s.status == .pausiert ? "Pausiert – tippen zum Fortsetzen" : "Training läuft – tippen zum Öffnen")
                                    .font(.caption)
                            }
                            Spacer()
                            Image(systemName: "chevron.up")
                        }
                        .padding(12)
                        .background(.tint, in: RoundedRectangle(cornerRadius: 14))
                        .foregroundStyle(.black)
                    }
                    .padding(.horizontal).padding(.bottom, 54)
                }
            }
            .alert("Hinweis", isPresented: Binding(get: { store.lastError != nil }, set: { if !$0 { store.lastError = nil } })) {
                Button("OK", role: .cancel) {}
            } message: { Text(store.lastError ?? "") }
        }
    }
}
