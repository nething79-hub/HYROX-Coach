import {
  FitnessLevel,
  Duration,
  Focus,
  UserPreferences,
  LocationType,
  WorkoutFormat,
  Coach,
  Exercise,
} from "../types";
import { AUTO_STRUCTURE, isSelectableStructure } from "../utils/structureCatalog";
import { normalizeTracks } from "../utils/tracks";

export const VALID_LOCATION_TYPES: LocationType[] = ["Indoor", "Outdoor"];
export const VALID_FITNESS_LEVELS: FitnessLevel[] = Object.values(FitnessLevel);
export const VALID_DURATIONS: Duration[] = Object.values(Duration);
export const VALID_FOCUSES: Focus[] = Object.values(Focus);
export const VALID_FORMATS: WorkoutFormat[] = [
  "HYROX",
  "CrossFit",
  "Murph",
  "Deadly Dozen",
  "Hunter McIntyre",
  "Megan Jacoby",
  "Mat Fraser",
  "Tia-Clair Toomey",
  "Rich Froning",
  "Hybrid Pool Workout",
  "Custom",
];
export const VALID_COACHES: Coach[] = [
  "Thomas",
  "Simon",
  "Martin",
  "Lena",
  "Maja",
  "Jasmin",
  "Anna",
];

export const DEFAULT_EQUIPMENT =
  "Runs (350m/700m/1000m pro Runde), 2 Rower, 2 SkiErgs, 2 Cycling Bikes, 2 Tyres (40kg/25kg), KB je 2× (8/12/16/20/24/32), DB je 2× (8/10/15/17.5/20), LH je 2× (10/15/20), Plates je 4× (5/10/15/25), Springseile, Wallballs je 2x (4/5/6/9/10), 4x Sandbags (10/20kg), 10 Gummi- und 10 TRX Bänder, 2 Sled Push, 1 Sled Pull, 1 Skillmill, 1x Dippstation, 6x Walls";

export interface RecentWorkoutSummary {
  title: string;
  mainExercises: string[];
  structureId?: string;
}

/**
 * Entfernt Zeilenumbrüche, Backticks, spitze Klammern und geschweifte Klammern.
 */
export function sanitizeText(val: unknown, maxLen: number): string {
  if (typeof val !== "string") return "";
  return val.replace(/[\r\n`<>{}]+/g, " ").trim().slice(0, maxLen);
}

export function validateDate(val: unknown): boolean {
  return typeof val === "string" && /^\d{4}-\d{2}-\d{2}$/.test(val.trim());
}

export function validateTime(val: unknown): boolean {
  return typeof val === "string" && /^\d{2}:\d{2}$/.test(val.trim());
}

export function validateZip(val: unknown): boolean {
  return typeof val === "string" && /^\d{5}$/.test(val.trim());
}

export function validatePrefs(input: any): UserPreferences {
  const obj = typeof input === "object" && input !== null ? input : {};

  const locationType: LocationType = VALID_LOCATION_TYPES.includes(obj.locationType)
    ? obj.locationType
    : "Outdoor";

  const level: FitnessLevel = VALID_FITNESS_LEVELS.includes(obj.level)
    ? obj.level
    : FitnessLevel.INTERMEDIATE;

  const duration: Duration = VALID_DURATIONS.includes(obj.duration)
    ? obj.duration
    : Duration.STANDARD;

  const focus: Focus = VALID_FOCUSES.includes(obj.focus)
    ? obj.focus
    : Focus.HYBRID;

  const format: WorkoutFormat = VALID_FORMATS.includes(obj.format)
    ? obj.format
    : "HYROX";

  const coach: Coach = VALID_COACHES.includes(obj.coach)
    ? obj.coach
    : "Thomas";

  const rawP = Number(obj.participants);
  const participants = Number.isFinite(rawP)
    ? Math.min(Math.max(Math.round(rawP), 1), 60)
    : 10;

  const ygig = Boolean(obj.ygig);
  const winterStyle = Boolean(obj.winterStyle);
  const skipWeather = Boolean(obj.skipWeather);
  const structure = isSelectableStructure(obj.structure) ? obj.structure : AUTO_STRUCTURE;

  const rawZip = typeof obj.zipCode === "string" ? obj.zipCode.trim() : "";
  const zipCode = /^\d{5}$/.test(rawZip) ? rawZip : "";

  const rawDate = typeof obj.date === "string" ? obj.date.trim() : "";
  const date = /^\d{4}-\d{2}-\d{2}$/.test(rawDate)
    ? rawDate
    : new Date().toISOString().split("T")[0];

  const rawTime = typeof obj.time === "string" ? obj.time.trim() : "";
  const time = /^\d{2}:\d{2}$/.test(rawTime)
    ? rawTime
    : new Date().toTimeString().slice(0, 5);

  const mustHave = sanitizeText(obj.mustHave, 300);
  const trainingNotes = sanitizeText(obj.trainingNotes, 300);
  const rawEquip = sanitizeText(obj.equipment, 1500);
  const equipment = rawEquip.length > 0 ? rawEquip : DEFAULT_EQUIPMENT;

  return {
    locationType,
    level,
    duration,
    focus,
    format,
    equipment,
    mustHave,
    trainingNotes,
    zipCode,
    date,
    time,
    coach,
    participants,
    ygig,
    winterStyle,
    skipWeather,
    structure,
  };
}

export function validateOriginalExercise(input: any): Exercise {
  const obj = typeof input === "object" && input !== null ? input : {};
  return {
    name: sanitizeText(obj.name, 200) || "Exercise",
    reps: sanitizeText(obj.reps, 200) || "10x",
    ...(obj.repsScaled ? { repsScaled: sanitizeText(obj.repsScaled, 200) } : {}),
    ...(obj.weight ? { weight: sanitizeText(obj.weight, 100) } : {}),
    ...(obj.weightScaled ? { weightScaled: sanitizeText(obj.weightScaled, 100) } : {}),
    ...(obj.techniqueCue ? { techniqueCue: sanitizeText(obj.techniqueCue, 300) } : {}),
    ...(Array.isArray(obj.trackReps)
      ? { trackReps: obj.trackReps.slice(0, 4).map((r: unknown) => sanitizeText(r, 30)) }
      : {}),
    ...(obj.stationColor ? { stationColor: sanitizeText(obj.stationColor, 20) } : {}),
  };
}

/** Varianten eines Zwei-Varianten-Blocks (fuer den Uebungs-Tausch). Ungueltig -> undefined. */
export function validateTracks(input: unknown) {
  const tracks = normalizeTracks(input).map((t) => ({
    ...t,
    name: sanitizeText(t.name, 16) || "Variante",
    ...(t.run ? { run: sanitizeText(t.run, 16) } : {}),
    ...(t.profile ? { profile: sanitizeText(t.profile, 24) } : {}),
    ...(t.color ? { color: sanitizeText(t.color, 20) } : {}),
    ...(t.estimate ? { estimate: sanitizeText(t.estimate, 12) } : {}),
  }));
  return tracks.length >= 2 ? tracks : undefined;
}

export function validateExistingExercises(input: any): string[] {
  if (!Array.isArray(input)) return [];
  return input
    .slice(0, 60)
    .map((item) => sanitizeText(item, 100))
    .filter(Boolean);
}

export function validateRecent(input: any): RecentWorkoutSummary[] {
  if (!Array.isArray(input)) return [];
  return input.slice(0, 8).map((item) => {
    const obj = typeof item === "object" && item !== null ? item : {};
    const title = sanitizeText(obj.title, 100) || "Workout";
    const rawExercises = Array.isArray(obj.mainExercises) ? obj.mainExercises : [];
    const mainExercises = rawExercises
      .slice(0, 12)
      .map((ex: any) => sanitizeText(ex, 60))
      .filter(Boolean);
    const structureId = sanitizeText(obj.structureId, 40) || undefined;
    return { title, mainExercises, ...(structureId ? { structureId } : {}) };
  });
}
