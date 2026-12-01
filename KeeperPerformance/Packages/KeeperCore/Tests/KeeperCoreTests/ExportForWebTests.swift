import XCTest
@testable import KeeperCore

/// Exportiert Bibliotheken und Beschriftungen als JSON für die Web-App (KeeperWeb).
/// Läuft nur, wenn die Umgebungsvariable KEEPER_WEB_EXPORT auf einen Zielordner zeigt.
final class ExportForWebTests: XCTestCase {
    func labels<T: LabeledEnum & RawRepresentable>(_ type: T.Type) -> [String: String] where T.RawValue == String {
        Dictionary(uniqueKeysWithValues: T.allCases.map { ($0.rawValue, $0.label) })
    }

    func testExportForWeb() throws {
        guard let dir = ProcessInfo.processInfo.environment["KEEPER_WEB_EXPORT"] else {
            throw XCTSkip("KEEPER_WEB_EXPORT nicht gesetzt")
        }
        let url = URL(fileURLWithPath: dir, isDirectory: true)
        try FileManager.default.createDirectory(at: url, withIntermediateDirectories: true)
        let enc = JSONEncoder()
        enc.outputFormatting = [.prettyPrinted, .sortedKeys]

        struct Library: Encodable {
            var exercises: [Exercise]
            var templates: [WorkoutTemplate]
            var routines: [MobilityRoutine]
        }
        try enc.encode(Library(exercises: ExerciseLibrary.all, templates: WorkoutLibrary.all, routines: MobilityLibrary.all))
            .write(to: url.appendingPathComponent("library.json"))

        var meta: [String: [String: String]] = [
            "seasonPhase": labels(SeasonPhase.self),
            "seasonPhaseExplanation": Dictionary(uniqueKeysWithValues: SeasonPhase.allCases.map { ($0.rawValue, $0.explanation) }),
            "seasonPhaseStrength": Dictionary(uniqueKeysWithValues: SeasonPhase.allCases.map { ($0.rawValue, String($0.strengthSessionsPerWeek)) }),
            "trainingLevel": labels(TrainingLevel.self),
            "equipment": labels(Equipment.self),
            "muscleGroup": labels(MuscleGroup.self),
            "trainingGoal": labels(TrainingGoal.self),
            "intensity": labels(Intensity.self),
            "trainingLocation": labels(TrainingLocation.self),
            "workoutType": labels(WorkoutType.self),
            "workoutTypeStrength": Dictionary(uniqueKeysWithValues: WorkoutType.allCases.map { ($0.rawValue, $0.isStrength ? "1" : "0") }),
            "mobilityFocus": labels(MobilityFocus.self),
            "bodyArea": labels(BodyArea.self),
            "exerciseCategory": labels(ExerciseCategory.self),
            "routineMoment": labels(RoutineMoment.self),
            "eventKind": labels(EventKind.self),
            "nutritionMode": labels(NutritionMode.self),
            "weightGoalType": labels(WeightGoalType.self),
            "mealType": labels(MealType.self),
            "appearanceMode": labels(AppearanceMode.self),
            "performanceTest": labels(PerformanceTestType.self),
            "performanceTestUnit": Dictionary(uniqueKeysWithValues: PerformanceTestType.allCases.map { ($0.rawValue, $0.unit) }),
            "performanceTestHigherBetter": Dictionary(uniqueKeysWithValues: PerformanceTestType.allCases.map { ($0.rawValue, $0.higherIsBetter ? "1" : "0") }),
            "performanceTestCategory": Dictionary(uniqueKeysWithValues: PerformanceTestType.allCases.map { ($0.rawValue, $0.category) }),
            "performanceTestProtocol": Dictionary(uniqueKeysWithValues: PerformanceTestType.allCases.map { ($0.rawValue, $0.protocolText) }),
            "metric": Dictionary(uniqueKeysWithValues: MetricType.allCases.map { ($0.rawValue, $0.label) }),
            "metricUnit": Dictionary(uniqueKeysWithValues: MetricType.allCases.map { ($0.rawValue, $0.unit) }),
            "dataSource": Dictionary(uniqueKeysWithValues: DataSource.allCases.map { ($0.rawValue, $0.label) }),
        ]
        meta["equipmentHome"] = Dictionary(uniqueKeysWithValues: Equipment.homeDefault.map { ($0.rawValue, "1") })
        meta["equipmentGym"] = Dictionary(uniqueKeysWithValues: Equipment.gymDefault.map { ($0.rawValue, "1") })
        meta["equipmentHall"] = Dictionary(uniqueKeysWithValues: Equipment.hallDefault.map { ($0.rawValue, "1") })
        try enc.encode(meta).write(to: url.appendingPathComponent("meta.json"))
    }
}
