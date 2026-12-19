
export enum FitnessLevel {
  ROOKIE = "Rookies",
  INTERMEDIATE = "Fortgeschrittene",
  PRO = "Pro/Elite"
}

export enum Duration {
  SHORT = "Kurz (< 45 Min)",
  STANDARD = "Standard (60 Min)",
  LONG = "Lang (> 90 Min)"
}

export enum Focus {
  CARDIO = "Laufen & Ausdauer",
  STRENGTH = "Kraft & Sleds",
  HYBRID = "Hybrid / Competition Sim",
  VO2MAX = "VO2 Max / High Intensity"
}

export type WorkoutFormat = "HYROX" | "CrossFit" | "Murph" | "Deadly Dozen" | "Hunter McIntyre" | "Megan Jacoby" | "Mat Fraser" | "Tia-Clair Toomey" | "Rich Froning" | "Hybrid Pool Workout" | "Custom";

export type Coach = "Thomas" | "Simon" | "Martin" | "Lena" | "Maja" | "Jasmin" | "Anna";
export type LocationType = "Indoor" | "Outdoor";

export interface Exercise {
  name: string;
  reps: string;
  repsScaled?: string;
  weight?: string;
  weightScaled?: string;
  notes?: string;
  coachNotes?: string;
  techniqueCue?: string;
  /** Nur in tracks-Blocks: Farbe der Station, z.B. "Rot" */
  stationColor?: string;
  /** Nur in tracks-Blocks: Reps/Distanz je Variante (gleiche Reihenfolge wie block.tracks) */
  trackReps?: string[];
  /** Nur in tracks-Blocks, optional: Gewicht je Variante, falls die Varianten unterschiedlich schwer arbeiten */
  trackWeights?: string[];
}

export interface StationInfo {
  name: string;
  equipment: string;
  athletes: number;
  rotation: string;
}

/**
 * Bausteine eines Workout-Abschnitts.
 * Jeder Typ bekommt auf dem Poster eine eigene Darstellung (siehe
 * components/poster/blockRenderers.tsx). Neue Workout-Formate werden ueber
 * neue Blocktypen ergaenzt, nicht ueber ein neues Poster.
 *
 * - list:     klassische Liste (For Time, Chipper, Runden)
 * - interval: EMOM / E2MOM / Tabata (workTime, restTime, rounds)
 * - amrap:    AMRAP / Time Cap (timeCap)
 * - ladder:   Rep-Schema wie 21-15-9 (repScheme)
 * - partner:  YGIG / Split / Synchro (partnerMode)
 * - stations: Stationsrotation fuer Gruppen
 * - buyin:    Buy-in / Cash-out (label)
 * - tracks:   Zwei (oder mehr) gleichwertige Varianten parallel, z.B.
 *             Gelb = lauf-lastig (400m), Blau = kraft-lastig (200m, mehr Reps).
 *             Reps je Variante stehen in exercise.trackReps.
 */
export type BlockType = 'list' | 'interval' | 'amrap' | 'ladder' | 'partner' | 'stations' | 'buyin' | 'tracks';

export const BLOCK_TYPES: BlockType[] = ['list', 'interval', 'amrap', 'ladder', 'partner', 'stations', 'buyin', 'tracks'];

/** Eine Variante in einem tracks-Block (z.B. Gruppe Gelb). */
export interface BlockTrack {
  /** Anzeigename, z.B. "Gelb" */
  name: string;
  /** Farbname ("Gelb") oder Hex ("#FACC15") */
  color?: string;
  /** Laufdistanz vor jeder Station, z.B. "400m" */
  run?: string;
  /** Charakter der Variante, z.B. "Lauf-lastig" / "Kraft-lastig" */
  profile?: string;
  /** Geschaetzte Gesamtdauer der Variante, z.B. "~32`" */
  estimate?: string;
}

export type PartnerMode = 'ygig' | 'split' | 'synchro';

export interface WorkoutBlock {
  type: BlockType;
  /** Optionale Ueberschrift des Blocks, z.B. "Buy-in", "Part A" */
  label?: string;
  exercises: Exercise[];
  rounds?: string;      // "3", "5 Rounds"
  workTime?: string;    // "40s`", "5`"
  restTime?: string;    // "20s`", "1`"
  timeCap?: string;     // "12`"
  repScheme?: string;   // "21-15-9"
  partnerMode?: PartnerMode;
  note?: string;        // kurzer Hinweis auf dem Poster
  tracks?: BlockTrack[]; // nur bei type 'tracks'
}

export interface WorkoutSection {
  title: string;
  duration: string;
  /**
   * Flache Uebungsliste. Bleibt aus Kompatibilitaetsgruenden erhalten
   * (Swap, Coach-AI, Teilen-Text, History). Wenn `blocks` gesetzt ist,
   * entspricht `exercises` immer den aneinandergehaengten Uebungen aller
   * Blocks (siehe utils/blocks.ts -> flattenBlocks).
   */
  exercises: Exercise[];
  /** Strukturierte Bausteine. Fehlt das Feld, gilt `exercises` als ein `list`-Block. */
  blocks?: WorkoutBlock[];
  coachStrategy?: string;
  athleteStrategy?: string;
  stations?: StationInfo[];
}

export interface WeatherInfo {
  location: string;
  temperature: string;
  condition: string;
  adjustmentsApplied: string;
}

export interface WorkoutPlan {
  id?: string;
  createdAt?: number;
  title: string;
  description: string;
  weather: WeatherInfo;
  briefing: WorkoutSection;
  warmup: WorkoutSection;
  workout1: WorkoutSection;
  workout2: WorkoutSection | null; // Optional
  cooldown: WorkoutSection;
  quote: string;
  teaser?: string; 
  usedEquipment?: string[]; // New Field for filtered equipment list
  scheduledDate?: string;
  scheduledTime?: string;
  coach: Coach;
  extremeWeatherSuitability?: string; 
  equipmentRationale?: string;
  trainingNotes?: string;
  /** Gewaehlte Struktur aus der Format-Bibliothek (server/formats.ts), z.B. "emom-amrap" */
  structureId?: string;
}

export interface UserPreferences {
  locationType: LocationType; 
  level: FitnessLevel;
  duration: Duration;
  focus: Focus;
  format: WorkoutFormat;
  equipment: string;
  mustHave: string; 
  trainingNotes?: string;
  zipCode: string;
  date: string;
  time: string;
  coach: Coach;
  participants: number;
  ygig: boolean;
  winterStyle: boolean; 
  skipWeather?: boolean; 
  /** Struktur aus utils/structureCatalog.ts oder "auto" (Standard) */
  structure?: string;
}

export interface TrainingDay {
  dayNumber: number;
  isRestDay: boolean;
  type?: string;
  description?: string;
  workoutSummary?: string;
  workout?: WorkoutPlan;
  focus?: string;
  completed?: boolean;
}

export interface TrainingWeek {
  weekNumber: number;
  focus?: string;
  days: TrainingDay[];
}

export interface TrainingPlan {
  id: string;
  title: string;
  description?: string;
  goal?: string;
  weeks: TrainingWeek[];
  createdAt: number;
}