import Foundation
import KeeperCore
#if canImport(HealthKit)
import HealthKit
#endif

enum HealthError: LocalizedError {
    case notAvailable
    var errorDescription: String? { "Apple Health ist auf diesem Gerät nicht verfügbar." }
}

/// Liest Gesundheitsdaten aus Apple Health (HealthKit). Garmin Connect kann – je nach Einstellung in der
/// Garmin-Connect-App – Schritte, Herzfrequenz, Ruhepuls, Schlaf, Gewicht u. a. nach Apple Health schreiben.
/// Body Battery, Trainingsbereitschaft und Garmin-Stress werden NICHT über Apple Health geteilt.
@MainActor
final class HealthKitService {
    #if canImport(HealthKit)
    private let store = HKHealthStore()
    #endif

    var isAvailable: Bool {
        #if canImport(HealthKit)
        HKHealthStore.isHealthDataAvailable()
        #else
        false
        #endif
    }

    #if canImport(HealthKit)
    private var readTypes: Set<HKObjectType> {
        var set: Set<HKObjectType> = [HKCategoryType(.sleepAnalysis), HKObjectType.workoutType()]
        let ids: [HKQuantityTypeIdentifier] = [.heartRateVariabilitySDNN, .restingHeartRate, .heartRate, .stepCount,
                                               .activeEnergyBurned, .vo2Max, .bodyMass, .bodyFatPercentage]
        for id in ids { set.insert(HKQuantityType(id)) }
        return set
    }

    private var shareTypes: Set<HKSampleType> { [HKObjectType.workoutType(), HKQuantityType(.bodyMass)] }
    #endif

    func requestAuthorization() async throws {
        #if canImport(HealthKit)
        guard isAvailable else { throw HealthError.notAvailable }
        try await store.requestAuthorization(toShare: shareTypes, read: readTypes)
        #else
        throw HealthError.notAvailable
        #endif
    }

    /// Liest Messwerte seit `since`. Nicht vorhandene Daten werden einfach nicht geliefert (keine Schätzungen).
    func fetch(since: Date) async throws -> [MetricSample] {
        #if canImport(HealthKit)
        guard isAvailable else { throw HealthError.notAvailable }
        var out: [MetricSample] = []
        let bpm = HKUnit.count().unitDivided(by: .minute())
        out += try await discrete(.heartRateVariabilitySDNN, unit: .secondUnit(with: .milli), as: .hrv, since: since)
        out += try await discrete(.restingHeartRate, unit: bpm, as: .ruhepuls, since: since)
        out += try await discrete(.vo2Max, unit: HKUnit(from: "ml/kg*min"), as: .vo2max, since: since)
        out += try await discrete(.bodyMass, unit: .gramUnit(with: .kilo), as: .gewicht, since: since)
        out += try await discrete(.bodyFatPercentage, unit: .percent(), as: .koerperfett, since: since, factor: 100)
        out += try await daily(.stepCount, unit: .count(), as: .schritte, since: since)
        out += try await daily(.activeEnergyBurned, unit: .kilocalorie(), as: .aktiveKalorien, since: since)
        out += try await sleep(since: since)
        return out
        #else
        throw HealthError.notAvailable
        #endif
    }

    #if canImport(HealthKit)
    private func discrete(_ id: HKQuantityTypeIdentifier, unit: HKUnit, as type: MetricType, since: Date,
                          factor: Double = 1) async throws -> [MetricSample] {
        let predicate = HKQuery.predicateForSamples(withStart: since, end: nil)
        let descriptor = HKSampleQueryDescriptor(predicates: [.quantitySample(type: HKQuantityType(id), predicate: predicate)],
                                                 sortDescriptors: [SortDescriptor(\.endDate, order: .reverse)], limit: 2000)
        let samples = try await descriptor.result(for: store)
        // Eigene, von Keeper geschriebene Gewichtswerte nicht doppelt einlesen
        let ownBundle = Bundle.main.bundleIdentifier
        return samples.filter { $0.sourceRevision.source.bundleIdentifier != ownBundle }.map {
            MetricSample(type: type, value: $0.quantity.doubleValue(for: unit) * factor, date: $0.endDate,
                         source: .appleHealth, externalID: $0.uuid.uuidString)
        }
    }

    private func daily(_ id: HKQuantityTypeIdentifier, unit: HKUnit, as type: MetricType, since: Date) async throws -> [MetricSample] {
        let cal = Calendar.keeper
        let start = cal.startOfDay(for: since)
        let predicate = HKSamplePredicate.quantitySample(type: HKQuantityType(id),
                                                         predicate: HKQuery.predicateForSamples(withStart: start, end: nil))
        let descriptor = HKStatisticsCollectionQueryDescriptor(predicate: predicate, options: .cumulativeSum,
                                                               anchorDate: start, intervalComponents: DateComponents(day: 1))
        let collection = try await descriptor.result(for: store)
        var out: [MetricSample] = []
        collection.enumerateStatistics(from: start, to: Date()) { stats, _ in
            guard let sum = stats.sumQuantity() else { return }
            let day = stats.startDate
            let key = "hk-\(type.rawValue)-\(Int(day.timeIntervalSince1970))"
            out.append(MetricSample(type: type, value: sum.doubleValue(for: unit), date: day.addingTimeInterval(20 * 3600),
                                    source: .appleHealth, externalID: key))
        }
        return out
    }

    /// Schlafdauer pro Nacht (dem Aufwachtag zugeordnet). Bei mehreren Quellen zählt die Quelle mit der längsten Dauer,
    /// damit sich überlappende Aufzeichnungen (iPhone + Uhr) nicht addieren.
    private func sleep(since: Date) async throws -> [MetricSample] {
        let predicate = HKQuery.predicateForSamples(withStart: since, end: nil)
        let descriptor = HKSampleQueryDescriptor(predicates: [.categorySample(type: HKCategoryType(.sleepAnalysis), predicate: predicate)],
                                                 sortDescriptors: [SortDescriptor(\.startDate)])
        let samples = try await descriptor.result(for: store)
        let asleep = HKCategoryValueSleepAnalysis.allAsleepValues.map(\.rawValue)
        let cal = Calendar.keeper
        var perDaySource: [Date: [String: Double]] = [:]
        var lastEnd: [Date: Date] = [:]
        for s in samples where asleep.contains(s.value) {
            let day = cal.startOfDay(for: s.endDate)
            let src = s.sourceRevision.source.bundleIdentifier
            perDaySource[day, default: [:]][src, default: 0] += s.endDate.timeIntervalSince(s.startDate)
            lastEnd[day] = max(lastEnd[day] ?? s.endDate, s.endDate)
        }
        return perDaySource.compactMap { day, bySource in
            guard let seconds = bySource.values.max(), seconds > 3600 else { return nil }
            return MetricSample(type: .schlafdauer, value: seconds / 3600, date: lastEnd[day] ?? day,
                                source: .appleHealth, externalID: "hk-sleep-\(Int(day.timeIntervalSince1970))")
        }
    }
    #endif

    func saveWorkout(_ session: WorkoutSession) async {
        #if canImport(HealthKit)
        guard isAvailable, let end = session.endedAt else { return }
        let config = HKWorkoutConfiguration()
        config.activityType = session.type.isStrength ? .traditionalStrengthTraining
            : (session.type == .mobility || session.type == .stretching ? .flexibility : .functionalStrengthTraining)
        let builder = HKWorkoutBuilder(healthStore: store, configuration: config, device: .local())
        do {
            try await builder.beginCollection(at: session.startedAt)
            try await builder.endCollection(at: end)
            _ = try await builder.finishWorkout()
        } catch {
            // Speichern ist optional – Fehler blockieren die App nicht
        }
        #endif
    }

    func saveWeight(_ kg: Double, date: Date) async {
        #if canImport(HealthKit)
        guard isAvailable else { return }
        let sample = HKQuantitySample(type: HKQuantityType(.bodyMass), quantity: HKQuantity(unit: .gramUnit(with: .kilo), doubleValue: kg),
                                      start: date, end: date)
        try? await store.save(sample)
        #endif
    }
}
