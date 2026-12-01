// Datenmodell der Web-App. Feldnamen und Werte entsprechen der nativen App (KeeperCore),
// damit JSON-Exporte zwischen beiden Varianten austauschbar sind. Datumswerte sind ISO-8601-Strings.

export type ISODate = string

export type Weekday = 1 | 2 | 3 | 4 | 5 | 6 | 7 // 1 = Sonntag … 7 = Samstag (wie Calendar.weekday)
export type SeasonPhase = 'saisonvorbereitung' | 'wettkampfphase' | 'saisonpause' | 'uebergang'
export type TrainingLevel = 'einsteiger' | 'fortgeschritten' | 'leistungssport'
export type Intensity = 'leicht' | 'mittel' | 'hoch'
export type TrainingLocation = 'zuhause' | 'fitnessstudio' | 'sporthalle' | 'draussen' | 'ueberall'
export type ExerciseMeasure = 'gewichtWiederholungen' | 'wiederholungen' | 'zeit' | 'distanz'
export type BlockKind = 'einzeln' | 'supersatz' | 'zirkel'
export type SetType = 'aufwaermen' | 'arbeit' | 'dropsatz'
export type SessionStatus = 'laufend' | 'pausiert' | 'abgeschlossen' | 'abgebrochen'
export type EventKind =
  | 'mannschaftstraining' | 'torhuetertraining' | 'spiel' | 'krafttraining' | 'mobility' | 'regeneration'
  | 'termin' | 'sonstiges'
export type EventSource = 'manuell' | 'wiederkehrend' | 'automatisch'
export type DataSource = 'garmin' | 'appleHealth' | 'manuell' | 'berechnet' | 'demo'
export type MetricType =
  | 'ruhepuls' | 'hrv' | 'schlafdauer' | 'schlafqualitaet' | 'bodyBattery' | 'stress' | 'schritte'
  | 'aktiveKalorien' | 'trainingsbelastung' | 'erholungszeit' | 'vo2max' | 'gewicht' | 'koerperfett'
  | 'trainingsbereitschaft' | 'herzfrequenz'
export type NutritionMode = 'aus' | 'einfach' | 'detailliert'
export type WeightGoalType = 'halten' | 'aufbauen' | 'reduzieren'
export type MealType = 'fruehstueck' | 'mittagessen' | 'abendessen' | 'snack' | 'vorTraining' | 'nachTraining'
export type AppearanceMode = 'system' | 'hell' | 'dunkel'
export type PerformanceTestType =
  | 'countermovementJump' | 'standweitsprung' | 'seitlicherSprung' | 'reaktionLineal' | 'reaktionApp'
  | 'shuffle5105' | 'seitlicherShuffle4x5' | 'sitAndReach' | 'seitlicheGraetsche' | 'yBalance' | 'unterarmstuetz'
  | 'einbeinstand'
// Freie Strings für umfangreiche Aufzählungen (Beschriftungen kommen aus meta.json)
export type Equipment = string
export type MuscleGroup = string
export type TrainingGoal = string
export type WorkoutType = string
export type ExerciseCategory = string
export type MobilityFocus = string
export type BodyArea = string
export type RoutineMoment = string

export interface TimeOfDay { hour: number; minute: number }

export interface RecurringSession {
  id: string
  kind: EventKind
  title: string
  weekday: Weekday
  start: TimeOfDay
  durationMinutes: number
  intensity: Intensity
}

export interface AthleteProfile {
  name: string
  age: number
  heightCm: number
  weightKg: number
  trainingLevel: TrainingLevel
  league: string
  goals: TrainingGoal[]
  personalGoalsText: string
  recurringSessions: RecurringSession[]
  gameDays: Weekday[]
  defaultGameTime: TimeOfDay
  availableMinutesPerSession: number
  maxExtraSessionsPerWeek: number
  equipment: Equipment[]
  gymAccess: boolean
  hallAccess: boolean
  mobilityLevel: number
  limitations: string[]
  preferredTrainingDays: Weekday[]
  preferredTrainingTime: TimeOfDay
  garminModel: string
  seasonPhase: SeasonPhase
  weightGoal: WeightGoalType
  targetWeightKg?: number
  nutritionMode: NutritionMode
}

export interface Exercise {
  id: string
  name: string
  category: ExerciseCategory
  measure: ExerciseMeasure
  instructions: string[]
  primaryMuscles: MuscleGroup[]
  secondaryMuscles: MuscleGroup[]
  equipment: Equipment[]
  difficulty: number
  recommendedSets: number
  recommendedReps: string
  defaultRestSeconds: number
  defaultDurationSeconds?: number
  perSide: boolean
  commonMistakes: string[]
  safetyNotes: string[]
  easierVariantID?: string
  harderVariantID?: string
  alternativeIDs: string[]
  keeperBenefit: string
  goals: TrainingGoal[]
  symbol: string
  userMediaFile?: string
  isCustom: boolean
  weightIncrementKg: number
}

export interface WorkoutItem {
  id: string
  exerciseID: string
  sets: number
  reps: string
  durationSeconds?: number
  restSeconds: number
  warmupSets: number
  targetRPE?: number
  notes: string
}

export interface WorkoutBlock {
  id: string
  kind: BlockKind
  title: string
  rounds: number
  restAfterRoundSeconds: number
  items: WorkoutItem[]
}

export interface WorkoutTemplate {
  id: string
  name: string
  type: WorkoutType
  summary: string
  goals: TrainingGoal[]
  estimatedMinutes: number
  intensity: Intensity
  location: TrainingLocation
  phases: SeasonPhase[]
  blocks: WorkoutBlock[]
  isFavorite: boolean
  isCustom: boolean
}

export interface MobilityStep {
  id: string
  exerciseID: string
  durationSeconds: number
  perSide: boolean
  cue: string
}

export interface MobilityRoutine {
  id: string
  name: string
  summary: string
  focus: MobilityFocus[]
  moment: RoutineMoment
  steps: MobilityStep[]
  transitionSeconds: number
  isCustom: boolean
  isFavorite: boolean
}

export interface SetLog {
  id: string
  type: SetType
  reps?: number
  weightKg?: number
  durationSeconds?: number
  distanceMeters?: number
  rpe?: number
  rir?: number
  completed: boolean
  completedAt?: ISODate
}

export interface ExerciseLog {
  id: string
  exerciseID: string
  blockID?: string
  substitutedFromID?: string
  sets: SetLog[]
  notes: string
}

export interface WorkoutSession {
  id: string
  templateID?: string
  name: string
  type: WorkoutType
  startedAt: ISODate
  endedAt?: ISODate
  status: SessionStatus
  pausedAt?: ISODate
  pausedSeconds: number
  exercises: ExerciseLog[]
  sessionRPE?: number
  notes: string
  calendarEventID?: string
  isDemo: boolean
}

export interface CalendarEvent {
  id: string
  kind: EventKind
  title: string
  start: ISODate
  durationMinutes: number
  intensity: Intensity
  templateID?: string
  mobilityRoutineID?: string
  important: boolean
  source: EventSource
  autoReason?: string
  locked: boolean
  completedSessionID?: string
  recurringID?: string
  notes: string
}

export interface PlanChange {
  id: string
  date: ISODate
  action: 'hinzugefuegt' | 'angepasst' | 'entfernt'
  eventID: string
  summary: string
  reason: string
  previous?: CalendarEvent
}

export interface MetricSample {
  id: string
  type: MetricType
  value: number
  date: ISODate
  source: DataSource
  externalID?: string
}

export interface PainReport { id: string; area: BodyArea; intensity: number; note: string }

export interface DailyCheckIn {
  id: string
  date: ISODate
  energy: number
  soreness: number
  sleepQuality: number
  motivation: number
  stress: number
  wellbeing: number
  pains: PainReport[]
  note: string
  isDemo: boolean
}

export interface BodyMeasurement {
  id: string
  date: ISODate
  waistCm?: number
  hipCm?: number
  chestCm?: number
  armCm?: number
  thighCm?: number
  calfCm?: number
  note: string
}

export interface ProgressPhoto { id: string; date: ISODate; fileName: string; note: string }

export interface FoodEntry {
  id: string
  date: ISODate
  meal: MealType
  name: string
  kcal?: number
  proteinG?: number
  carbsG?: number
  fatG?: number
  simpleRating?: number
  hasProteinSource: boolean
  hasVegetables: boolean
}

export interface WaterEntry { id: string; date: ISODate; milliliters: number }

export interface NutritionGoals { kcal: number; proteinG: number; carbsG: number; fatG: number; waterMl: number }

export interface PlannedMeal { id: string; weekday: Weekday; meal: MealType; description: string }

export interface GameRecord {
  id: string
  date: ISODate
  opponent: string
  homeGame: boolean
  minutesPlayed: number
  saves: number
  goalsAgainst: number
  sevenMeterSaves: number
  sevenMeterFaced: number
  rating: number
  notes: string
  isDemo: boolean
}

export interface PerformanceTestResult {
  id: string
  type: PerformanceTestType
  date: ISODate
  value: number
  note: string
  isDemo: boolean
}

export interface MobilityCompletion { id: string; routineID: string; date: ISODate; seconds: number; isDemo: boolean }

export interface CoachMessage {
  id: string
  date: ISODate
  role: 'nutzer' | 'coach'
  text: string
  origin?: 'regelbasiert' | 'ki'
}

export interface AppSettings {
  appearance: AppearanceMode
  accentHex: string
  demoMode: boolean
  aiConsent: boolean
  aiEnabled: boolean
  restTimerSound: boolean
  restTimerHaptics: boolean
  autoStartRestTimer: boolean
  healthKitEnabled: boolean
  writeWorkoutsToHealth: boolean
  garminRelayURL: string
  cloudBackupEnabled: boolean
  units: string
}

export interface AppData {
  schemaVersion: number
  profile?: AthleteProfile
  settings: AppSettings
  customExercises: Exercise[]
  customTemplates: WorkoutTemplate[]
  hiddenTemplateIDs: string[]
  favoriteTemplateIDs: string[]
  favoriteExerciseIDs: string[]
  customRoutines: MobilityRoutine[]
  favoriteRoutineIDs: string[]
  events: CalendarEvent[]
  planChanges: PlanChange[]
  sessions: WorkoutSession[]
  mobilityCompletions: MobilityCompletion[]
  checkIns: DailyCheckIn[]
  metrics: MetricSample[]
  syncStatus: unknown[]
  measurements: BodyMeasurement[]
  photos: ProgressPhoto[]
  foods: FoodEntry[]
  water: WaterEntry[]
  nutritionGoals?: NutritionGoals
  mealPlan: PlannedMeal[]
  games: GameRecord[]
  tests: PerformanceTestResult[]
  coachHistory: CoachMessage[]
  /// Nur Web: vom Nutzer gelöschte Wiederholungstermine (Schlüssel aus recurrenceKey)
  skippedRecurrences?: string[]
}
