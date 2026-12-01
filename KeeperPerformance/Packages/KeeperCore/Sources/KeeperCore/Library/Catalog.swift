import Foundation

/// Vereint Standardbibliothek und eigene Inhalte. Eigene Einträge mit gleicher ID überschreiben Standardinhalte
/// (so lassen sich vorkonfigurierte Einheiten bearbeiten, ohne das Original zu verlieren).
public struct Catalog {
    public let exercises: [String: Exercise]
    public let templates: [String: WorkoutTemplate]
    public let routines: [String: MobilityRoutine]

    public init(data: AppData) {
        var ex = ExerciseLibrary.byID
        for e in data.customExercises { ex[e.id] = e }
        exercises = ex

        var t = WorkoutLibrary.byID
        for c in data.customTemplates { t[c.id] = c }
        for id in data.hiddenTemplateIDs { t[id] = nil }
        for id in data.favoriteTemplateIDs { t[id]?.isFavorite = true }
        templates = t

        var r = MobilityLibrary.byID
        for c in data.customRoutines { r[c.id] = c }
        for id in data.favoriteRoutineIDs { r[id]?.isFavorite = true }
        routines = r
    }

    public var sortedExercises: [Exercise] { exercises.values.sorted { $0.name.localizedCompare($1.name) == .orderedAscending } }
    public var sortedTemplates: [WorkoutTemplate] {
        templates.values.sorted { ($0.isFavorite ? 0 : 1, $0.name) < ($1.isFavorite ? 0 : 1, $1.name) }
    }
    public var sortedRoutines: [MobilityRoutine] { routines.values.sorted { $0.totalSeconds < $1.totalSeconds } }

    public func alternatives(for exercise: Exercise, available: Set<Equipment>? = nil) -> [Exercise] {
        var ids = exercise.alternativeIDs
        if let e = exercise.easierVariantID { ids.append(e) }
        if let h = exercise.harderVariantID { ids.append(h) }
        var result = ids.compactMap { exercises[$0] }
        // Ergänzend: gleiche Hauptmuskeln und Kategorie
        let similar = exercises.values.filter {
            $0.id != exercise.id && $0.category == exercise.category
                && !Set($0.primaryMuscles).isDisjoint(with: exercise.primaryMuscles) && !ids.contains($0.id)
        }.sorted { $0.name < $1.name }
        result.append(contentsOf: similar.prefix(4))
        if let available { result = result.filter { $0.isPossible(with: available) } }
        var seen = Set<String>()
        return result.filter { seen.insert($0.id).inserted }
    }
}
