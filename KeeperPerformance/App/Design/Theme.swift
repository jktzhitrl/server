import SwiftUI
import UIKit
import KeeperCore

extension Color {
    init(hex: String) {
        var s = hex.trimmingCharacters(in: .whitespacesAndNewlines).replacingOccurrences(of: "#", with: "")
        if s.count == 3 { s = s.map { "\($0)\($0)" }.joined() }
        let v = UInt64(s, radix: 16) ?? 0x7CFF4F
        self.init(red: Double((v >> 16) & 0xFF) / 255, green: Double((v >> 8) & 0xFF) / 255, blue: Double(v & 0xFF) / 255)
    }

    /// Akzentfarbe: im Dunkelmodus unverändert (Neon), im Hellmodus so weit abgedunkelt,
    /// dass Text auf hellem Grund mindestens 4,5:1 Kontrast hat (WCAG AA).
    static func accent(hex: String) -> Color {
        var s = hex.trimmingCharacters(in: .whitespacesAndNewlines).replacingOccurrences(of: "#", with: "")
        if s.count == 3 { s = s.map { "\($0)\($0)" }.joined() }
        let v = UInt64(s, radix: 16) ?? 0x7CFF4F
        let r = CGFloat((v >> 16) & 0xFF) / 255, g = CGFloat((v >> 8) & 0xFF) / 255, b = CGFloat(v & 0xFF) / 255
        func lin(_ c: CGFloat) -> CGFloat { c <= 0.03928 ? c / 12.92 : pow((c + 0.055) / 1.055, 2.4) }
        func lum(_ f: CGFloat) -> CGFloat { 0.2126 * lin(r * f) + 0.7152 * lin(g * f) + 0.0722 * lin(b * f) }
        var f: CGFloat = 1
        while lum(f) > 0.18 && f > 0.1 { f -= 0.02 }   // (1,05)/(L+0,05) ≥ 4,5 ⇔ L ≤ 0,183
        let dark = UIColor(red: r, green: g, blue: b, alpha: 1)
        let light = UIColor(red: r * f, green: g * f, blue: b * f, alpha: 1)
        return Color(uiColor: UIColor { $0.userInterfaceStyle == .dark ? dark : light })
    }

    /// Anthrazit-Töne, passen sich Hell/Dunkel an.
    static let cardBackground = Color(uiColor: UIColor { $0.userInterfaceStyle == .dark
        ? UIColor(red: 0.13, green: 0.14, blue: 0.15, alpha: 1) : UIColor(red: 0.97, green: 0.97, blue: 0.98, alpha: 1) })
    static let appBackground = Color(uiColor: UIColor { $0.userInterfaceStyle == .dark
        ? UIColor(red: 0.06, green: 0.065, blue: 0.07, alpha: 1) : UIColor.systemGroupedBackground })
    static let subtleStroke = Color.primary.opacity(0.08)

    static func readiness(_ level: ReadinessLevel) -> Color {
        switch level {
        case .gruen: .green
        case .gelb: .yellow
        case .rot: .red
        case .unbekannt: .gray
        }
    }
}

enum Theme {
    static let presetAccents: [(String, String)] = [
        ("Neongrün", "#7CFF4F"), ("Signalgelb", "#FFD60A"), ("Cyan", "#32D7FF"), ("Orange", "#FF9F0A"),
        ("Pink", "#FF375F"), ("Violett", "#BF5AF2"), ("Weiß", "#F2F2F7")
    ]
}

/// Prüft, ob ein SF-Symbol existiert, sonst Ersatzsymbol.
func safeSymbol(_ name: String, fallback: String = "figure.strengthtraining.functional") -> String {
    UIImage(systemName: name) != nil ? name : fallback
}

// MARK: - Bausteine

struct Card<Content: View>: View {
    var padding: CGFloat = 16
    @ViewBuilder var content: Content
    var body: some View {
        content
            .padding(padding)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Color.cardBackground, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 18, style: .continuous).stroke(Color.subtleStroke))
    }
}

struct SectionTitle: View {
    var title: String
    var symbol: String?
    var trailing: AnyView? = nil
    var body: some View {
        HStack {
            if let symbol { Image(systemName: symbol).foregroundStyle(.tint) }
            Text(title).font(.headline)
            Spacer()
            trailing
        }
    }
}

struct SourceBadge: View {
    var source: DataSource
    var body: some View {
        Text(source.label)
            .font(.caption2.weight(.semibold))
            .padding(.horizontal, 6).padding(.vertical, 2)
            .background(source == .demo ? Color.orange.opacity(0.25) : Color.secondary.opacity(0.15), in: Capsule())
            .foregroundStyle(source == .demo ? .orange : .secondary)
    }
}

/// Kachel für einen Messwert. Nicht verfügbare Werte werden eindeutig als „nicht verfügbar“ gekennzeichnet.
struct MetricTile: View {
    var type: MetricType
    var sample: MetricSample?
    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack(spacing: 6) {
                Image(systemName: type.symbol).foregroundStyle(.tint)
                Text(type.label).font(.caption).foregroundStyle(.secondary).lineLimit(1)
            }
            if let s = sample {
                HStack(alignment: .firstTextBaseline, spacing: 3) {
                    Text(type.format(s.value)).font(.title3.weight(.bold)).monospacedDigit()
                    if type != .schlafdauer { Text(type.unit).font(.caption).foregroundStyle(.secondary) }
                }
                HStack(spacing: 4) {
                    SourceBadge(source: s.source)
                    Text(s.date, format: .relative(presentation: .named)).font(.caption2).foregroundStyle(.secondary)
                }
            } else {
                Text("nicht verfügbar").font(.subheadline.weight(.medium)).foregroundStyle(.secondary)
                Text(type.possibleSources.contains(.appleHealth) ? "Health/Garmin verbinden" : "nur über Garmin")
                    .font(.caption2).foregroundStyle(.tertiary)
            }
        }
        .frame(maxWidth: .infinity, minHeight: 82, alignment: .leading)
        .padding(12)
        .background(Color.cardBackground, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).stroke(Color.subtleStroke))
    }
}

struct BigButton: View {
    var title: String
    var symbol: String
    var role: ButtonRole? = nil
    var prominent = true
    var action: () -> Void
    var body: some View {
        Button(role: role, action: action) {
            Label(title, systemImage: symbol)
                .font(.headline)
                .frame(maxWidth: .infinity, minHeight: 56)
        }
        .buttonStyle(.borderedProminent)
        .tint(prominent ? Color.accentColor : Color.secondary.opacity(0.35))
        .foregroundStyle(prominent ? Color.black : Color.primary)
        .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
    }
}

struct DemoBanner: View {
    var body: some View {
        Label("DEMO-MODUS – alle Werte sind Beispieldaten", systemImage: "exclamationmark.triangle.fill")
            .font(.caption.weight(.semibold))
            .foregroundStyle(.black)
            .padding(.vertical, 6).frame(maxWidth: .infinity)
            .background(Color.orange)
    }
}

struct ExerciseIllustration: View {
    var exercise: Exercise
    var size: CGFloat = 56
    var body: some View {
        Group {
            if let file = exercise.userMediaFile, let img = UIImage(contentsOfFile: MediaStore.url(file).path) {
                Image(uiImage: img).resizable().scaledToFill()
            } else {
                Image(systemName: safeSymbol(exercise.symbol))
                    .resizable().scaledToFit().padding(size * 0.2)
                    .foregroundStyle(.tint)
            }
        }
        .frame(width: size, height: size)
        .background(Color.accentColor.opacity(0.12), in: RoundedRectangle(cornerRadius: size * 0.25, style: .continuous))
        .clipShape(RoundedRectangle(cornerRadius: size * 0.25, style: .continuous))
    }
}

/// Skala 1–5 mit großen Tasten.
struct ScalePicker: View {
    var title: String
    var lowLabel: String
    var highLabel: String
    @Binding var value: Int
    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(title).font(.subheadline.weight(.semibold))
            HStack(spacing: 8) {
                ForEach(1...5, id: \.self) { n in
                    Button { value = n } label: {
                        Text("\(n)").font(.headline).frame(maxWidth: .infinity, minHeight: 44)
                            .background(value == n ? Color.accentColor : Color.secondary.opacity(0.15),
                                        in: RoundedRectangle(cornerRadius: 10))
                            .foregroundStyle(value == n ? Color.black : Color.primary)
                    }.buttonStyle(.plain)
                }
            }
            HStack { Text(lowLabel); Spacer(); Text(highLabel) }.font(.caption2).foregroundStyle(.secondary)
        }
    }
}

extension Date {
    var dayTime: String { formatted(.dateTime.weekday(.abbreviated).day().month(.abbreviated).hour().minute().locale(.keeper)) }
    var dayOnly: String { formatted(.dateTime.weekday(.wide).day().month(.wide).locale(.keeper)) }
    var timeOnly: String { formatted(.dateTime.hour().minute().locale(.keeper)) }
}

func formatKg(_ v: Double?) -> String {
    guard let v else { return "–" }
    return v == v.rounded() ? "\(Int(v)) kg" : String(format: "%.1f kg", locale: .keeper, v)
}

func formatDuration(_ seconds: Int) -> String {
    let m = seconds / 60, s = seconds % 60
    return String(format: "%d:%02d", locale: .keeper, m, s)
}
