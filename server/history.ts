import fs from "node:fs";
import path from "node:path";
import { WorkoutPlan } from "../types";
import { RecentWorkoutSummary } from "./validate";
import { flattenBlocks, getSectionBlocks } from "../utils/blocks";

/**
 * Serverseitige Workout-History fuer die Abwechslung.
 *
 * Warum: Die History im Browser (localStorage) gibt es pro Geraet - bei der
 * automatischen Generierung ueber n8n (?generate=true) ist sie immer leer.
 * Deshalb merkt sich der Server die letzten Workouts selbst.
 *
 * Speicher:
 * - Immer im Arbeitsspeicher (geht bei Neustart/Cold Start verloren).
 * - Zusaetzlich in einer JSON-Datei, wenn HISTORY_FILE gesetzt ist
 *   (z.B. auf ein persistentes Volume). Ohne Variable: nur Arbeitsspeicher.
 *   Fuer dauerhafte Speicherung ueber mehrere Instanzen spaeter Firestore o.ae.
 */

const MAX_ENTRIES = 20;
const HISTORY_FILE = process.env.HISTORY_FILE ? path.resolve(process.env.HISTORY_FILE) : "";

export interface ServerHistoryEntry extends RecentWorkoutSummary {
  createdAt: number;
}

let entries: ServerHistoryEntry[] = [];
let loaded = false;

const load = () => {
  if (loaded) return;
  loaded = true;
  if (!HISTORY_FILE) return;
  try {
    const raw = JSON.parse(fs.readFileSync(HISTORY_FILE, "utf8"));
    if (Array.isArray(raw)) {
      entries = raw
        .filter((e) => e && typeof e.title === "string" && Array.isArray(e.mainExercises))
        .slice(0, MAX_ENTRIES);
    }
  } catch {
    // Datei fehlt oder ist kaputt -> leer starten
  }
};

const persist = () => {
  if (!HISTORY_FILE) return;
  try {
    fs.mkdirSync(path.dirname(HISTORY_FILE), { recursive: true });
    fs.writeFileSync(HISTORY_FILE, JSON.stringify(entries), "utf8");
  } catch (e) {
    console.warn("[history] Konnte History nicht speichern:", (e as Error).message);
  }
};

/** Kurzfassung eines Plans fuer den Prompt. */
export const summarizePlan = (plan: WorkoutPlan): RecentWorkoutSummary => {
  const names = [plan.workout1, plan.workout2]
    .flatMap((sec) => (sec ? flattenBlocks(getSectionBlocks(sec)) : []))
    .map((e) => e.name)
    .filter(Boolean);
  return {
    title: plan.title || "Workout",
    mainExercises: names.slice(0, 12),
    ...(plan.structureId ? { structureId: plan.structureId } : {}),
  };
};

export const recordWorkout = (plan: WorkoutPlan): void => {
  load();
  entries = [{ ...summarizePlan(plan), createdAt: Date.now() }, ...entries].slice(0, MAX_ENTRIES);
  persist();
};

export const getServerHistory = (limit = 8): RecentWorkoutSummary[] => {
  load();
  return entries.slice(0, limit).map(({ createdAt: _c, ...rest }) => rest);
};

/**
 * Fuehrt Browser- und Server-History zusammen (Browser zuerst, weil sie die
 * Reihenfolge des aktuellen Coaches kennt), ohne doppelte Titel.
 */
export const mergeRecent = (client: RecentWorkoutSummary[], limit = 8): RecentWorkoutSummary[] => {
  const seen = new Set<string>();
  const out: RecentWorkoutSummary[] = [];
  for (const item of [...client, ...getServerHistory(limit)]) {
    const key = item.title.trim().toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
    if (out.length >= limit) break;
  }
  return out;
};
