import { Duration, FitnessLevel, Focus, UserPreferences } from "../types";
import { getStructureOption } from "../utils/structureCatalog";

const meta = (id: string) => {
  const opt = getStructureOption(id);
  if (!opt) throw new Error(`Struktur ${id} fehlt in utils/structureCatalog.ts`);
  return opt;
};

/**
 * Format-Bibliothek: Die App waehlt die Workout-STRUKTUR vor, die KI fuellt sie
 * nur noch mit Uebungen, Gewichten und Zeiten. So entsteht Abwechslung
 * zuverlaessig statt zufaellig.
 *
 * Jede Struktur beschreibt, welche Blocks (siehe types.ts -> BlockType) Workout 1
 * und ggf. Workout 2 haben sollen. Die Texte landen 1:1 im Prompt.
 */

export interface WorkoutStructure {
  id: string;
  /** Kurzer Name fuer UI und Prompt */
  name: string;
  /** Ein Satz fuer die Auswahl im UI */
  summary: string;
  /** Wofuer die Struktur gut passt (Gewichtung bei Auto-Auswahl) */
  focus: Focus[];
  /** Erlaubte Dauern (leer = alle) */
  durations?: Duration[];
  minParticipants?: number;
  /** Nur sinnvoll im Partner-Modus */
  requiresPartner?: boolean;
  /** Feste Struktur fuer ein bestimmtes Format (wird dann immer gewaehlt) */
  forFormat?: string;
  /** Nur fuer diese Formate (leer = alle) */
  formats?: string[];
  /** Gut fuer grosse Gruppen (eingebaute Rotation/Wellen) - wird ab 12 Personen bevorzugt */
  groupFriendly?: boolean;
  /** Nur auf ausdruecklichen Wunsch (Formular/URL), nie per Auto-Auswahl */
  manualOnly?: boolean;
  /** Bauplan fuer die KI */
  blueprint: (ctx: StructureContext) => string;
}

export interface StructureContext {
  participants: number;
  teams: number;
  partner: boolean;
  duration: Duration;
  /** Gleichzeitig nutzbare Ergometer (Summe aller Rower/SkiErgs/Bikes) */
  ergCount: number;
  /** Leistungsniveau (fuer Tempo-/Zeitannahmen, z.B. bei Zwei Varianten) */
  level?: FitnessLevel;
}

/** Laufzeit-Annahmen je Level: Sekunden pro 100m inkl. Wechsel. */
const runSecPer100 = (level?: FitnessLevel): number =>
  level === FitnessLevel.ROOKIE ? 38 : level === FitnessLevel.PRO ? 26 : 31;

const fmtSec = (sec: number): string => {
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return m > 0 ? `${m}:${String(s).padStart(2, "0")} Min` : `${s} s`;
};

const mainMinutes = (d: Duration): string =>
  d === Duration.SHORT ? "20–25" : d === Duration.LONG ? "45–60" : "30–40";

export const STRUCTURES: WorkoutStructure[] = [
  {
    ...meta("hyrox-sim"),
    focus: [Focus.HYBRID, Focus.CARDIO],
    formats: ["HYROX", "Hunter McIntyre", "Megan Jacoby", "Custom"],
    groupFriendly: true,
    blueprint: (c) => `
      - workout1.blocks: GENAU 1 Block type "list" mit 'rounds' (z.B. "3" oder "4") und label "Rounds for Time" oder "Race Sim".
        Uebungen abwechselnd: Run (oder Ergometer) -> HYROX-Station -> Run -> HYROX-Station.
        Mindestens 4 VERSCHIEDENE HYROX-Stationen, davon mindestens 1 Ergometer (SkiErg oder Row) und - falls erlaubt und vorhanden - Sled Push oder Pull.
        Knappe Geraete (siehe GERÄTE-KAPAZITÄT) per Wellenstart oder Stationsversatz loesen und die Regel in 'note' schreiben.
        Hauptteil ca. ${mainMinutes(c.duration)} Min. 'timeCap' setzen.
      - workout2: optional ein kurzer "buyin"-artiger Finisher ODER null.`,
  },
  {
    ...meta("emom-amrap"),
    groupFriendly: true,
    focus: [Focus.HYBRID, Focus.VO2MAX, Focus.STRENGTH],
    blueprint: () => `
      - workout1.blocks: 2 Blocks.
        1) type "interval" OHNE restTime (= EMOM): workTime "1\`", rounds 10–16, 2–4 Uebungen, die sich minuetlich abwechseln (M1, M2, M3 ...).
        2) type "amrap": timeCap 8–14\`, 3–4 Uebungen.
      - workout2: null.`,
  },
  {
    ...meta("ladder"),
    focus: [Focus.HYBRID, Focus.STRENGTH, Focus.VO2MAX],
    blueprint: (c) => `
      - workout1.blocks: 3 Blocks.
        1) type "buyin" (label "Buy-in"): 1 Ausdauer-Element (Run/Ergometer).
        2) type "ladder": repScheme wie "21-15-9", "15-12-9-6-3" oder "10-8-6-4-2", timeCap passend, 2–3 Uebungen. Bei Uebungen im Ladder-Block 'reps' leer lassen (das Schema gilt).
        3) type "buyin" mit label "Cash-out": 1 Element (z.B. Sled, Carry, Ergometer).
        Gesamt ca. ${mainMinutes(c.duration)} Min.
      - workout2: optional kurzer Core-Finisher oder null.`,
  },
  {
    ...meta("erg-intervals"),
    groupFriendly: true,
    focus: [Focus.CARDIO, Focus.VO2MAX],
    blueprint: (c) => `
      - workout1.blocks: 1–2 Blocks type "interval" MIT workTime UND restTime (z.B. 3\` on / 1\` off, 40s\` on / 20s\` off), rounds passend.
        Pro Intervall ein Ergometer oder Lauf plus max. 1 kurze Station.
        ${c.ergCount > 0 ? `Es gibt ${c.ergCount} Ergometer gleichzeitig - wer kein Ergometer hat, laeuft oder macht die Station (Rotation in coachStrategy erklaeren).` : "Keine Ergometer im Inventar: Laufen bzw. Skillmill nutzen."}
      - workout2: optional ein Tabata (type "interval", label "Tabata", workTime "20s\`", restTime "10s\`", rounds "8") oder null.`,
  },
  {
    ...meta("strength-metcon"),
    focus: [Focus.STRENGTH, Focus.HYBRID],
    blueprint: () => `
      - workout1.blocks: 2 Blocks.
        1) type "interval" mit label "Strength", workTime "2\`" (E2MOM), rounds 5–6, 1–2 schwere Grunduebungen (Deadlift, Front Squat, Push Press, Sandbag Clean ...).
        2) type "list" mit label "For Time" und timeCap 8–12\`, 2–3 Uebungen.
      - workout2: null.`,
  },
  {
    ...meta("chipper"),
    focus: [Focus.HYBRID, Focus.CARDIO, Focus.STRENGTH],
    durations: [Duration.STANDARD, Duration.LONG],
    blueprint: (c) => `
      - workout1.blocks: 1 Block type "list" mit label "Chipper" und timeCap (ca. ${mainMinutes(c.duration)} Min), 6–10 Uebungen absteigend oder gemischt, inkl. Laufen/Ergometer.
      - workout2: null.`,
  },
  {
    ...meta("partner-engine"),
    groupFriendly: true,
    focus: [Focus.HYBRID, Focus.CARDIO],
    requiresPartner: true,
    blueprint: (c) => `
      - ${c.teams} Teams a 2 Personen.
      - workout1.blocks: 1 Block type "partner" mit partnerMode "ygig", rounds (Bloecke a 5\` Arbeit + 1\` Pause), note mit der Regel in einem Satz.
        Pro Runde: 1) Run zusammen (z.B. 400m). 2) Partner A Ergometer (z.B. 250m), Partner B Station - dann tauschen. 3) Bis Blockende beide gemeinsam eine Max-Reps-/Halte-Uebung ohne Equipment (Sit-ups, Plank, Wall Sit, Air Squats ...).
        Ergometer- und Stationsart wechseln von Runde zu Runde.
      - workout2: null.`,
  },
  {
    ...meta("station-rotation"),
    groupFriendly: true,
    focus: [Focus.HYBRID, Focus.STRENGTH, Focus.CARDIO],
    minParticipants: 6,
    blueprint: (c) => `
      - workout1.blocks: 1 Block type "stations" mit workTime (z.B. "4\`") und rounds = Anzahl Stationen, note mit Rotationsregel.
        Jede Uebung im Block = eine Station. Fuelle zusaetzlich 'workout1.stations' (Summe 'athletes' = ${c.participants}).
      - workout2: kurzer gemeinsamer Finisher (type "interval" oder "amrap", 4–8 Min) fuer alle gleichzeitig, OHNE knappe Geraete.`,
  },
  {
    ...meta("ascending-ladder"),
    focus: [Focus.VO2MAX, Focus.HYBRID],
    blueprint: (c) => `
      - workout1.blocks: 1 Block type "ladder" mit repScheme aufsteigend (z.B. "2-4-6-8-10-12-14") und timeCap ${c.duration === Duration.SHORT ? "15–18" : "18–24"}\`, 2–3 Uebungen. 'reps' der Uebungen leer lassen.
        Bei ${c.participants} Personen nur Geraete, die fuer alle gleichzeitig reichen (siehe GERÄTE-KAPAZITÄT), sonst Wellenstart in 'note'.
      - workout2: ${c.duration === Duration.SHORT ? "null" : "ein Ergometer-Finisher (type \"interval\", z.B. Row / Ski / Bike im Wechsel, 6–10 Min) – Pflicht beim Format HYROX"}.`,
  },
  {
    ...meta("dual-track"),
    groupFriendly: true,
    manualOnly: true,
    focus: [Focus.HYBRID, Focus.CARDIO, Focus.STRENGTH],
    minParticipants: 4,
    blueprint: (c) => {
      const pace = runSecPer100(c.level);
      const saved = 2 * pace; // 200m weniger pro Station
      const stations = c.duration === Duration.SHORT ? "4–5" : c.duration === Duration.LONG ? "6–8 (ggf. rounds \"2\")" : "5–6";
      return `
      - Zwei Gruppen trainieren GLEICHZEITIG an denselben Stationen. Beide Varianten müssen GLEICH FORDERND sein und ungefähr GLEICH LANG dauern.
        Der einzige Unterschied ist der Charakter: Variante 1 = viel Laufen, moderates Kraftvolumen. Variante 2 = wenig Laufen, deutlich mehr Kraftarbeit.
      - workout1.blocks: GENAU 1 Block type "tracks" mit label (max. 24 Zeichen, z.B. "Run vs. Strength"), ${stations} Stationen, note mit der Ablaufregel in einem Satz (z.B. "Run → Station → Run → Station … Gelb und Blau starten gleichzeitig").
        'tracks' = GENAU 2 Einträge in dieser Reihenfolge:
          1) {"name":"Gelb","color":"Gelb","run":"400m","profile":"Lauf-lastig","estimate":"~XX\`"}
          2) {"name":"Blau","color":"Blau","run":"200m","profile":"Kraft-lastig","estimate":"~XX\`"}
        Vor JEDER Station läuft jede Variante ihre 'run'-Distanz. Laufen NICHT als eigene Übung listen.
      - Jede Übung im Block = eine Station mit eigener 'stationColor' (Rot, Grün, Weiß, Silber, Lila, Pink, Orange, Türkis – keine doppelt, nicht Gelb/Blau) und 'trackReps' = [Gelb, Blau]. 'reps' = Wert für Gelb.
      - REPS FÜR BLAU NICHT EINFACH VERDOPPELN. Leite sie pro Station aus dem ZEITBUDGET ab:
        * Blau läuft pro Station 200m weniger. Bei Level "${c.level || "Fortgeschrittene"}" sind das ca. ${fmtSec(saved)} (≈ ${pace} s pro 100m). Diese Zeit füllt Blau an der Station mit zusätzlicher Arbeit.
        * Rechne mit dem realistischen Tempo JEDER Übung inkl. kurzer Pausen bei Ermüdung (Richtwerte: KB Swing ~2 s/Wdh, Goblet Squat ~2,5 s, Wallball ~3 s, KB Snatch ~2,5 s, Burpee ~4 s, Lunge ~2,5 s, Carry ~1 s pro 1 m inkl. Absetzen, Sit-up / Russian Twist ~1,5 s).
        * Berücksichtige die LOKALE ERMÜDUNG über die ganze Reihenfolge: Griff (Swings, Snatches, Carries), Schultern (Wallballs, Snatches, Presses), Beine (Squats, Lunges, Wallballs). Wo eine Region schon stark belastet ist, die Mehrarbeit kleiner halten und auf eine andere Station verlagern – oder für Blau ein höheres Gewicht in 'trackWeights' statt mehr Wiederholungen (nur Gewichte aus dem Inventar).
        * Folge: Jede Station hat einen EIGENEN Faktor (typisch ×1,3 bis ×2,2). NIEMALS überall denselben Faktor.
        * Gelb darf durch das viele Laufen nicht nur "leichter" sein: Gelb macht an den Stationen solides Volumen, damit die Kraft-Reize vergleichbar bleiben.
      - 'estimate' je Variante = geschätzte Gesamtdauer inkl. Laufen für dieses Level. Die beiden Werte dürfen höchstens 10 % auseinanderliegen. Hauptteil ca. ${mainMinutes(c.duration)} Min.
      - 'weight' im Format 'Frauen | Männer kg'. Gewichte müssen ausreichend vorhanden sein (beide Gruppen arbeiten gleichzeitig) – sonst Stationsversatz in 'note' beschreiben.
      - coachStrategy: kurz erklären, wie die Varianten ausgeglichen sind (eingesparte Laufzeit → Mehrarbeit je Station) und wie die Gruppen eingeteilt werden (z.B. Läufer-Typen in Gelb, Kraft-Typen in Blau oder frei wählbar).
      - athleteStrategy: Pacing-Tipp für BEIDE Varianten.
      - workout2: null oder ein kurzer gemeinsamer Finisher für alle (type "amrap" oder "interval", 4–6 Min, ohne knappe Geräte).`;
    },
  },
  // ---- Feste Strukturen fuer Formate mit klarer Vorgabe ----
  {
    ...meta("murph"),
    focus: [],
    forFormat: "Murph",
    blueprint: () => `
      - workout1.blocks: 3 Blocks: 1) type "buyin" Run 1 Meile. 2) type "list" mit label "Partition as needed": 100 Pull-ups (oder TRX Rows), 200 Push-ups, 300 Air Squats. 3) type "buyin" label "Cash-out": Run 1 Meile.
      - workout2: null.`,
  },
  {
    ...meta("deadly-dozen"),
    focus: [],
    forFormat: "Deadly Dozen",
    blueprint: () => `
      - workout1.blocks: 1 Block type "list" mit label "Deadly Dozen" und genau 12 Uebungen (oder 2 Blocks a 6 mit label "Part A"/"Part B").
      - workout2: null.`,
  },
];

export const getStructureById = (id?: string): WorkoutStructure | undefined =>
  STRUCTURES.find((s) => s.id === id);

const fits = (s: WorkoutStructure, prefs: UserPreferences, partner: boolean): boolean => {
  if (s.forFormat) return false;
  if (s.manualOnly) return false;
  if (s.formats && !s.formats.includes(prefs.format)) return false;
  if (s.durations && !s.durations.includes(prefs.duration)) return false;
  if (s.minParticipants && prefs.participants < s.minParticipants) return false;
  if (s.requiresPartner && !partner) return false;
  return true;
};

/**
 * Waehlt die Struktur fuer ein neues Workout.
 * 1. Feste Struktur fuers Format (Murph, Deadly Dozen)
 * 2. Vom Coach gewaehlte Struktur (prefs.structure)
 * 3. Auto: passend zu Fokus/Teilnehmern, NICHT unter den zuletzt genutzten,
 *    gewichtet zufaellig. Pool-Workouts haben eigene Regeln -> keine Vorgabe.
 */
export const pickStructure = (
  prefs: UserPreferences,
  recentStructureIds: string[],
  random: () => number = Math.random
): WorkoutStructure | undefined => {
  if (prefs.format === "Hybrid Pool Workout") return undefined;

  const fixed = STRUCTURES.find((s) => s.forFormat === prefs.format);
  if (fixed) return fixed;

  const partner = Boolean(prefs.ygig);
  const chosen = getStructureById(prefs.structure);
  if (chosen && !chosen.forFormat) return chosen;

  let all = STRUCTURES.filter((s) => fits(s, prefs, partner));
  // Ab 14 Personen nur noch Strukturen mit eingebauter Rotation (Live-Test: Leitern/Chipper
  // ueberbuchen bei 16 Personen KBs/Plates auch nach der Korrekturrunde)
  if (prefs.participants >= 14) {
    const friendly = all.filter((s) => s.groupFriendly);
    if (friendly.length > 0) all = friendly;
  }
  const recent = new Set(recentStructureIds.slice(0, 3));
  let pool = all.filter((s) => !recent.has(s.id));
  if (pool.length === 0) pool = all.filter((s) => s.id !== recentStructureIds[0]);
  if (pool.length === 0) pool = all;
  if (pool.length === 0) return undefined;

  // Passt zum Fokus -> 3x Gewicht, Partner-Struktur im Partner-Modus bevorzugen,
  // ab 12 Personen Strukturen mit eingebauter Rotation bevorzugen (knappe Geraete)
  const big = prefs.participants >= 12;
  const weights = pool.map(
    (s) =>
      (s.focus.includes(prefs.focus) ? 3 : 1) *
      (partner && s.requiresPartner ? 2 : 1) *
      (big ? (s.groupFriendly ? 2 : 0.4) : 1)
  );
  const total = weights.reduce((a, b) => a + b, 0);
  let r = random() * total;
  for (let i = 0; i < pool.length; i++) {
    r -= weights[i];
    if (r <= 0) return pool[i];
  }
  return pool[pool.length - 1];
};
