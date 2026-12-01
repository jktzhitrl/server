import SwiftUI
import UIKit
import AudioToolbox
import KeeperCore

struct MobilityListView: View {
    @Environment(AppStore.self) private var store
    @State private var minutes: Int?
    @State private var playing: MobilityRoutine?

    var body: some View {
        let all = store.catalog.sortedRoutines
        let list = minutes.map { MobilityLibrary.routines(forMinutes: $0, in: all) } ?? all
        List {
            Section {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack {
                        chip("Alle", nil)
                        ForEach([5, 10, 15, 20, 30], id: \.self) { chip("\($0) min", $0) }
                    }
                }
            }
            Section {
                ForEach(list) { r in
                    Button { playing = r } label: {
                        HStack(spacing: 12) {
                            Text("\(r.minutes)′").font(.headline.monospacedDigit()).frame(width: 46, height: 46)
                                .background(Color.accentColor.opacity(0.15), in: RoundedRectangle(cornerRadius: 12)).foregroundStyle(.tint)
                            VStack(alignment: .leading, spacing: 2) {
                                HStack(spacing: 4) {
                                    Text(r.name).font(.subheadline.weight(.semibold)).foregroundStyle(.primary)
                                    if r.isFavorite { Image(systemName: "star.fill").font(.caption2).foregroundStyle(.yellow) }
                                }
                                Text(r.summary).font(.caption).foregroundStyle(.secondary).lineLimit(2)
                                Text("\(r.moment.label) · \(r.focus.map(\.label).joined(separator: ", "))").font(.caption2).foregroundStyle(.tertiary)
                            }
                            Spacer()
                            Image(systemName: "play.circle.fill").font(.title2).foregroundStyle(.tint)
                        }
                    }
                    .swipeActions(edge: .leading) {
                        Button { store.toggleFavorite(routine: r.id) } label: { Label("Favorit", systemImage: "star") }.tint(.yellow)
                    }
                }
            } footer: {
                Text("Dynamische Routinen eignen sich vor Belastungen, ruhige Dehnungen eher danach oder abends.")
            }
        }
        .navigationTitle("Mobility")
        .fullScreenCover(item: $playing) { MobilityPlayerView(routine: $0) }
    }

    private func chip(_ title: String, _ value: Int?) -> some View {
        Button(title) { minutes = value }
            .buttonStyle(.bordered)
            .tint(minutes == value ? Color.accentColor : Color.secondary)
    }
}

/// Geführte Mobility-Routine mit Timer, Hinweisen für Seiten- und Übungswechsel.
struct MobilityPlayerView: View {
    @Environment(AppStore.self) private var store
    @Environment(\.dismiss) private var dismiss
    let routine: MobilityRoutine

    struct Phase: Hashable {
        var stepIndex: Int
        var side: String?      // "Links"/"Rechts"
        var seconds: Int
        var isTransition: Bool
        var message: String
    }

    @State private var phaseIndex = 0
    @State private var phaseEndsAt: Date?
    @State private var remainingWhenPaused: TimeInterval?
    @State private var startedAt = Date()
    @State private var finished = false

    private var phases: [Phase] {
        var out: [Phase] = []
        for (i, step) in routine.steps.enumerated() {
            let name = store.catalog.exercises[step.exerciseID]?.name ?? step.exerciseID
            if i > 0 { out.append(Phase(stepIndex: i, side: nil, seconds: routine.transitionSeconds, isTransition: true, message: "Nächste Übung: \(name)")) }
            if step.perSide {
                out.append(Phase(stepIndex: i, side: "Linke Seite", seconds: step.durationSeconds, isTransition: false, message: name))
                out.append(Phase(stepIndex: i, side: nil, seconds: routine.transitionSeconds, isTransition: true, message: "Seite wechseln"))
                out.append(Phase(stepIndex: i, side: "Rechte Seite", seconds: step.durationSeconds, isTransition: false, message: name))
            } else {
                out.append(Phase(stepIndex: i, side: nil, seconds: step.durationSeconds, isTransition: false, message: name))
            }
        }
        return out
    }

    var body: some View {
        NavigationStack {
            Group {
                if finished {
                    VStack(spacing: 16) {
                        Image(systemName: "checkmark.seal.fill").font(.system(size: 72)).foregroundStyle(.tint)
                        Text("Routine abgeschlossen").font(.title.bold())
                        BigButton(title: "Fertig", symbol: "checkmark") { dismiss() }.padding()
                    }
                } else {
                    TimelineView(.periodic(from: .now, by: 0.25)) { context in player(now: context.date) }
                }
            }
            .navigationTitle(routine.name)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Schließen") { dismiss() } } }
        }
        .onAppear { startedAt = Date(); start(phase: 0) }
        .onDisappear { UIApplication.shared.isIdleTimerDisabled = false }
    }

    @ViewBuilder
    private func player(now: Date) -> some View {
        let all = phases
        let idx = min(phaseIndex, all.count - 1)
        let phase = all[idx]
        let step = routine.steps[phase.stepIndex]
        let ex = store.catalog.exercises[step.exerciseID]
        let remaining = remainingWhenPaused ?? max(0, (phaseEndsAt ?? now).timeIntervalSince(now))
        VStack(spacing: 18) {
            ProgressView(value: Double(idx), total: Double(max(all.count - 1, 1))).padding(.horizontal)
            Spacer(minLength: 0)
            if let ex {
                ExerciseIllustration(exercise: ex, size: phase.isTransition ? 90 : 150)
                    .opacity(phase.isTransition ? 0.5 : 1)
            }
            Text(phase.isTransition ? phase.message : (ex?.name ?? "")).font(.title2.bold()).multilineTextAlignment(.center)
            if let side = phase.side { Text(side).font(.headline).foregroundStyle(.tint) }
            if !phase.isTransition, !step.cue.isEmpty { Text(step.cue).font(.subheadline).foregroundStyle(.secondary) }
            Text(formatDuration(Int(remaining.rounded(.up)))).font(.system(size: 72, weight: .bold, design: .rounded)).monospacedDigit()
                .foregroundStyle(phase.isTransition ? .secondary : .primary)
            if !phase.isTransition, let ex {
                Text(ex.instructions.first ?? "").font(.footnote).foregroundStyle(.secondary).multilineTextAlignment(.center).padding(.horizontal)
            }
            Spacer(minLength: 0)
            HStack(spacing: 12) {
                BigButton(title: "Zurück", symbol: "backward.fill", prominent: false) { start(phase: max(0, idx - 1)) }
                BigButton(title: remainingWhenPaused == nil ? "Pause" : "Weiter", symbol: remainingWhenPaused == nil ? "pause.fill" : "play.fill") { togglePause(now: now) }
                BigButton(title: "Skip", symbol: "forward.fill", prominent: false) { advance(from: idx) }
            }
            .padding()
        }
        .onChange(of: remaining <= 0) { _, done in
            if done && remainingWhenPaused == nil { advance(from: idx) }
        }
    }

    private func start(phase index: Int) {
        UIApplication.shared.isIdleTimerDisabled = true
        phaseIndex = index
        remainingWhenPaused = nil
        phaseEndsAt = Date().addingTimeInterval(Double(phases[index].seconds))
    }

    private func advance(from idx: Int) {
        if idx >= phases.count - 1 {
            store.completeMobility(routine, seconds: Int(Date().timeIntervalSince(startedAt)))
            finished = true
            UINotificationFeedbackGenerator().notificationOccurred(.success)
            return
        }
        if store.data.settings.restTimerHaptics { UIImpactFeedbackGenerator(style: .rigid).impactOccurred() }
        if store.data.settings.restTimerSound { AudioServicesPlaySystemSound(1104) }
        start(phase: idx + 1)
    }

    private func togglePause(now: Date) {
        if let r = remainingWhenPaused {
            phaseEndsAt = Date().addingTimeInterval(r)
            remainingWhenPaused = nil
        } else {
            remainingWhenPaused = max(0, (phaseEndsAt ?? now).timeIntervalSince(now))
        }
    }
}
