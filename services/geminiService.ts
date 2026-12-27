import { UserPreferences, WorkoutPlan, Exercise, TrainingPlan, BlockTrack } from "../types";

/**
 * Client-seitiger API-Layer.
 *
 * WICHTIG: In dieser Datei darf NIEMALS ein Gemini-API-Key auftauchen.
 * Alle KI-Aufrufe laufen ueber die eigenen /api/*-Endpunkte; der Key bleibt
 * ausschliesslich auf dem Server (server/ai.ts).
 */

const CLIENT_HEADER = "X-App-Client";
const CLIENT_HEADER_VALUE = "hyrox-coach-assist";
const OLD_TOKEN_STORAGE_KEY = "hca_access_code";

// Alten Klartext-Key aus localStorage beim Start restlos entfernen
try {
  if (typeof window !== "undefined") {
    localStorage.removeItem(OLD_TOKEN_STORAGE_KEY);
  }
} catch {
  /* ignore */
}

let unauthorizedHandler: (() => void) | null = null;

export const setUnauthorizedHandler = (fn: (() => void) | null) => {
  unauthorizedHandler = fn;
};

// ---------------------------------------------------------------------------
// Zentraler Fetch-Helper (mit same-origin Credentials für Session Cookies)
// ---------------------------------------------------------------------------

const buildHeaders = (): Record<string, string> => ({
  "Content-Type": "application/json",
  [CLIENT_HEADER]: CLIENT_HEADER_VALUE,
});

async function apiFetch<T>(path: string, body: unknown, signal?: AbortSignal): Promise<T> {
  const res = await fetch(path, {
    method: "POST",
    credentials: "same-origin",
    headers: buildHeaders(),
    body: JSON.stringify(body),
    signal,
  });

  if (res.status === 401) {
    unauthorizedHandler?.();
    throw new Error("Zugangscode fehlt oder ist ungültig.");
  }

  if (res.status === 429) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || "Limit erreicht. Bitte später erneut versuchen.");
  }

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || `HTTP ${res.status}`);
  }

  return (await res.json()) as T;
}

// ---------------------------------------------------------------------------
// Konfiguration & Session / Login
// ---------------------------------------------------------------------------

export const fetchSession = async (): Promise<{ authRequired: boolean; authenticated: boolean }> => {
  try {
    const res = await fetch("/api/session", {
      credentials: "same-origin",
      headers: { [CLIENT_HEADER]: CLIENT_HEADER_VALUE },
    });
    if (!res.ok) return { authRequired: false, authenticated: true };
    return await res.json();
  } catch {
    return { authRequired: false, authenticated: true };
  }
};

export const fetchAppConfig = async (): Promise<{ authRequired: boolean }> => {
  try {
    const res = await fetch("/api/config", {
      credentials: "same-origin",
      headers: { [CLIENT_HEADER]: CLIENT_HEADER_VALUE },
    });
    if (!res.ok) return { authRequired: false };
    return await res.json();
  } catch {
    return { authRequired: false };
  }
};

export const verifyAccessCode = async (code: string): Promise<{ ok: boolean; error?: string }> => {
  try {
    const res = await fetch("/api/verify-code", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json", [CLIENT_HEADER]: CLIENT_HEADER_VALUE },
      body: JSON.stringify({ code }),
    });

    const data = await res.json().catch(() => ({}));
    if (res.status === 429) {
      return { ok: false, error: data.error || "Zu viele Fehlversuche. Bitte später erneut versuchen." };
    }
    if (!res.ok || !data.ok) {
      return { ok: false, error: data.error || "Zugangscode ungültig." };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: "Netzwerkfehler beim Prüfen des Zugangscodes." };
  }
};

export const logout = async (): Promise<void> => {
  try {
    await fetch("/api/logout", {
      method: "POST",
      credentials: "same-origin",
      headers: { [CLIENT_HEADER]: CLIENT_HEADER_VALUE },
    });
  } catch {
    /* ignore */
  }
};

// ---------------------------------------------------------------------------
// KI-Aufrufe
// ---------------------------------------------------------------------------

export const getRealWeatherForecast = async (
  zip: string,
  date: string,
  time: string,
  signal?: AbortSignal
): Promise<string> => {
  try {
    const data = await apiFetch<{ weather?: string }>(
      "/api/weather-forecast",
      { zip, date, time },
      signal
    );
    return data.weather || "Wetterdaten nicht verfügbar.";
  } catch (error: any) {
    if (error?.name === "AbortError") throw error;
    console.warn("Weather fetch failed:", error);
    return "Wetterdaten momentan nicht verfügbar. Gehe von durchschnittlichen Bedingungen aus.";
  }
};

export interface RecentWorkoutSummary {
  title: string;
  mainExercises: string[];
}

export const generateWorkoutPlan = async (
  prefs: UserPreferences,
  recentWorkouts?: RecentWorkoutSummary[],
  signal?: AbortSignal
): Promise<WorkoutPlan> => {
  try {
    const data = await apiFetch<{ plan?: WorkoutPlan }>(
      "/api/generate-workout",
      {
        prefs,
        recentWorkouts: recentWorkouts || [],
      },
      signal
    );
    if (!data.plan) {
      throw new Error("Kein Workout-Plan in der Server-Antwort enthalten.");
    }
    return data.plan;
  } catch (error: any) {
    if (error?.name === "AbortError") throw error;
    console.error("Fehler bei der Generierung des Workouts:", error);
    throw error;
  }
};

export type ImageImportMode = "adapt" | "exact";

/** Das Bild wird nur gesendet, nie lokal gespeichert. imageBase64 = JPEG ohne data:-Praefix. */
export const generateWorkoutFromImage = async (
  imageBase64: string,
  prefs: UserPreferences,
  mode: ImageImportMode,
  signal?: AbortSignal
): Promise<WorkoutPlan> => {
  const data = await apiFetch<{ plan?: WorkoutPlan }>(
    "/api/workout-from-image",
    { image: imageBase64, prefs, mode },
    signal
  );
  if (!data.plan) throw new Error("Kein Workout in der Server-Antwort enthalten.");
  return data.plan;
};

export const getAlternativeExercise = async (
  originalExercise: Exercise,
  sectionTitle: string,
  prefs: UserPreferences,
  existingExercises: string[],
  signal?: AbortSignal,
  /** Nur bei Zwei-Varianten-Blocks: die Varianten, fuer die Reps geliefert werden sollen */
  tracks?: BlockTrack[]
): Promise<Exercise> => {
  try {
    const data = await apiFetch<{ exercise?: Exercise }>(
      "/api/alternative-exercise",
      {
        originalExercise,
        sectionTitle,
        prefs,
        existingExercises,
        ...(tracks && tracks.length > 0 ? { tracks } : {}),
      },
      signal
    );
    if (!data.exercise) {
      throw new Error("Keine Alternativ-Übung generiert.");
    }
    return data.exercise;
  } catch (error: any) {
    if (error?.name === "AbortError") throw error;
    console.error("Fehler beim Tauschen der Übung:", error);
    throw error;
  }
};

export const askCoachAI = async (
  plan: WorkoutPlan,
  question: string,
  chatHistory: { role: string; text: string }[],
  signal?: AbortSignal
): Promise<string> => {
  try {
    const data = await apiFetch<{ answer?: string }>(
      "/api/ask-coach",
      {
        plan,
        question,
        chatHistory: chatHistory.slice(-10),
      },
      signal
    );
    return data.answer || "Ich konnte darauf keine Antwort generieren.";
  } catch (e: any) {
    if (e?.name === "AbortError") throw e;
    console.error("Coach AI Fehler:", e);
    return "Entschuldigung, ich bin gerade nicht erreichbar.";
  }
};

export const generateTrainingPlan = async (
  prefs: UserPreferences,
  weeks: number,
  daysPerWeek: number,
  goal: string,
  signal?: AbortSignal
): Promise<TrainingPlan> => {
  try {
    const data = await apiFetch<{ plan?: TrainingPlan }>(
      "/api/generate-training-plan",
      {
        prefs,
        weeks,
        daysPerWeek,
        goal,
      },
      signal
    );
    if (!data.plan) {
      throw new Error("Kein Trainingsplan in der Server-Antwort.");
    }
    return data.plan;
  } catch (error: any) {
    if (error?.name === "AbortError") throw error;
    console.error("Fehler bei der Generierung des Trainingsplans:", error);
    throw error;
  }
};
