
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
}

export interface StationInfo {
  name: string;
  equipment: string;
  athletes: number;
  rotation: string;
}

export interface WorkoutSection {
  title: string;
  duration: string;
  exercises: Exercise[];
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