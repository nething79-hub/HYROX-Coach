/**
 * Katalog der Workout-Strukturen (geteilt zwischen UI und Server).
 * Die Bauplaene fuer die KI stehen in server/formats.ts.
 */
export interface StructureOption {
  id: string;
  name: string;
  summary: string;
}

/** Strukturen, die der Coach im Formular gezielt auswaehlen kann. */
export const STRUCTURE_OPTIONS: StructureOption[] = [
  { id: "hyrox-sim", name: "HYROX Race Sim", summary: "Laufen und Stationen im Wechsel (Compromised Running)" },
  { id: "emom-amrap", name: "EMOM + AMRAP", summary: "Rhythmus im EMOM, danach ein AMRAP zum Ausbrennen" },
  { id: "ladder", name: "Buy-in · Ladder · Cash-out", summary: "Rep-Schema wie 21-15-9 zwischen Buy-in und Cash-out" },
  { id: "erg-intervals", name: "Ergo-Intervalle", summary: "Feste Arbeits- und Pausenfenster auf Ergometern und Laufen" },
  { id: "strength-metcon", name: "Kraft + Metcon", summary: "Ein schwerer Kraftteil, danach ein kurzes Metcon" },
  { id: "chipper", name: "Chipper", summary: "Eine lange Liste, einmal durch, auf Zeit" },
  { id: "partner-engine", name: "Partner Engine Builder", summary: "Gemeinsam laufen, Erg-Wechsel, gemeinsamer Finisher (Partner-Modus)" },
  { id: "station-rotation", name: "Stationsrotation", summary: "Gruppen rotieren durch feste Stationen, gemeinsamer Finisher" },
  { id: "ascending-ladder", name: "Aufsteigende Leiter", summary: "Jede Runde mehr Wiederholungen, bis die Zeit abläuft" },
  { id: "dual-track", name: "Zwei Varianten: Lauf vs. Kraft", summary: "2 Gruppen, gleich fordernd: Gelb läuft mehr (400m), Blau läuft weniger (200m) und macht mehr Kraftarbeit" },
];

/** Feste Strukturen fuer Formate mit klarer Vorgabe (nicht im Formular waehlbar). */
export const FIXED_STRUCTURES: StructureOption[] = [
  { id: "murph", name: "Murph", summary: "Run · 100 / 200 / 300 · Run" },
  { id: "deadly-dozen", name: "Deadly Dozen", summary: "12 Stationen am Stück" },
];

export const AUTO_STRUCTURE = "auto";

export const isSelectableStructure = (id: unknown): id is string =>
  typeof id === "string" && STRUCTURE_OPTIONS.some((s) => s.id === id);

export const getStructureOption = (id?: string): StructureOption | undefined =>
  [...STRUCTURE_OPTIONS, ...FIXED_STRUCTURES].find((s) => s.id === id);
