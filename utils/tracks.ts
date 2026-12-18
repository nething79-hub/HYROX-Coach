import { BlockTrack, Exercise, WorkoutBlock } from '../types';

/**
 * Helfer fuer tracks-Blocks ("Zwei Varianten").
 *
 * Idee: Zwei Gruppen trainieren parallel an denselben Stationen und sollen
 * gleich gefordert sein. Variante A laeuft mehr (z.B. 400m vor jeder Station),
 * Variante B laeuft weniger (200m) und fuellt die gesparte Zeit mit mehr
 * Kraftarbeit. Die Mehrarbeit wird pro Station aus dem Zeitbudget abgeleitet –
 * NICHT pauschal verdoppelt (siehe server/formats.ts -> "dual-track").
 */

export const TRACK_COLORS: Record<string, string> = {
  Gelb: '#FACC15',
  Blau: '#60A5FA',
  Rot: '#EF4444',
  Grün: '#22C55E',
  Weiß: '#F5F5F5',
  Silber: '#A3A3A3',
  Lila: '#A855F7',
  Pink: '#EC4899',
  Orange: '#F97316',
  Türkis: '#2DD4BF',
};

/** Farben fuer Stationen (ohne die typischen Gruppenfarben Gelb/Blau). */
export const STATION_COLOR_NAMES = ['Rot', 'Grün', 'Weiß', 'Silber', 'Lila', 'Pink', 'Orange', 'Türkis'];

/** Farbname ("Rot", "rot", "gruen") oder Hex -> Hex. Unbekannt -> Grau. */
export const resolveTrackColor = (c?: string): string => {
  if (!c) return '#6B7280';
  const t = c.trim();
  if (/^#[0-9a-f]{3,8}$/i.test(t)) return t;
  const key = t.charAt(0).toUpperCase() + t.slice(1).toLowerCase();
  const umlaut = key.replace('ue', 'ü').replace('ss', 'ß').replace('Weiss', 'Weiß');
  return TRACK_COLORS[key] || TRACK_COLORS[umlaut] || '#6B7280';
};

export const DEFAULT_TRACKS: BlockTrack[] = [
  { name: 'Gelb', color: 'Gelb', run: '400m', profile: 'Lauf-lastig' },
  { name: 'Blau', color: 'Blau', run: '200m', profile: 'Kraft-lastig' },
];

const str = (val: unknown, maxLen: number): string | undefined => {
  if (typeof val === 'number' && Number.isFinite(val)) return String(val);
  if (typeof val !== 'string') return undefined;
  const t = val.replace(/\s*\n\s*/g, ' ').trim().slice(0, maxLen);
  return t.length > 0 ? t : undefined;
};

/** Saeubert die Varianten eines Blocks (max. 4). */
export const normalizeTracks = (raw: unknown): BlockTrack[] => {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((t) => t && typeof t === 'object')
    .slice(0, 4)
    .map((t: any, i) => {
      const name = str(t.name, 16) || `Variante ${i + 1}`;
      const track: BlockTrack = { name };
      const color = str(t.color, 20);
      const run = str(t.run, 16);
      const profile = str(t.profile, 24);
      const estimate = str(t.estimate, 12);
      if (color) track.color = color;
      if (run) track.run = run;
      if (profile) track.profile = profile;
      if (estimate) track.estimate = estimate;
      return track;
    });
};

const strArray = (raw: unknown, count: number, maxLen: number): string[] => {
  const arr = Array.isArray(raw) ? raw : [];
  const out: string[] = [];
  for (let i = 0; i < count; i++) out.push(str(arr[i], maxLen) || '');
  return out;
};

/** Bringt trackReps/trackWeights einer Uebung auf die Anzahl der Varianten. */
export const normalizeTrackExercise = (ex: Exercise, count: number): Exercise => {
  const next: Exercise = { ...ex };
  const reps = strArray(ex.trackReps, count, 20);
  if (!reps[0] && ex.reps) reps[0] = ex.reps;
  next.trackReps = reps;
  if (reps[0]) next.reps = reps[0];

  const weights = strArray(ex.trackWeights, count, 30);
  if (weights.some(Boolean)) next.trackWeights = weights;
  else delete next.trackWeights;

  const color = str(ex.stationColor, 20);
  if (color) next.stationColor = color;
  else delete next.stationColor;
  return next;
};

/** Entfernt Varianten-Felder aus Uebungen, die nicht (mehr) in einem tracks-Block stehen. */
export const stripTrackFields = (ex: Exercise): Exercise => {
  if (!ex.trackReps && !ex.trackWeights && !ex.stationColor) return ex;
  const { trackReps, trackWeights, stationColor, ...rest } = ex;
  return rest;
};

/** "Gelb 400m" */
export const trackLabel = (t: BlockTrack): string => [t.name, t.run].filter(Boolean).join(' ');

/** "Gelb 20x / Blau 35x @ 16 | 24 kg" */
export const formatTrackReps = (tracks: BlockTrack[], ex: Exercise): string =>
  tracks
    .map((t, i) => {
      const reps = ex.trackReps?.[i] || '–';
      const w = ex.trackWeights?.[i];
      return `${t.name} ${reps}${w ? ` @ ${w}` : ''}`;
    })
    .join(' / ');

/** "Gelb 400m (Lauf-lastig) vs. Blau 200m (Kraft-lastig)" */
export const formatTracksSummary = (tracks: BlockTrack[]): string =>
  tracks.map((t) => `${trackLabel(t)}${t.profile ? ` (${t.profile})` : ''}`).join(' vs. ');

/** Fuehrende Zahl eines Rep-Strings + Einheit: "35x" -> {n:35, unit:"x"}, "120m" -> {n:120, unit:"m"} */
export const parseAmount = (val?: string): { n: number; unit: string } | null => {
  const m = (val || '').trim().match(/^(\d+(?:[.,]\d+)?)\s*([a-zA-Zäöü`'´]*)/);
  if (!m) return null;
  return { n: parseFloat(m[1].replace(',', '.')), unit: m[2].toLowerCase().replace(/[`'´]/g, '') };
};

/** "~32`", "32 Min", "ca. 30-34`" -> 32 (Mittelwert bei Spannen) */
export const parseMinutes = (val?: string): number | null => {
  const nums = (val || '').match(/\d+(?:[.,]\d+)?/g);
  if (!nums || nums.length === 0) return null;
  const vals = nums.slice(0, 2).map((n) => parseFloat(n.replace(',', '.')));
  return vals.reduce((a, b) => a + b, 0) / vals.length;
};

/**
 * Prueft, ob die Varianten eines tracks-Blocks plausibel ausbalanciert sind.
 * Liefert konkrete Probleme fuer die Korrekturrunde der KI (leer = ok).
 */
export const checkTrackBalance = (block: WorkoutBlock): string[] => {
  const problems: string[] = [];
  const tracks = block.tracks || [];
  const where = `Block "${block.label || 'Zwei Varianten'}"`;
  if (tracks.length < 2) {
    problems.push(`${where}: 'tracks' braucht genau 2 Varianten (z.B. Gelb 400m lauf-lastig, Blau 200m kraft-lastig).`);
    return problems;
  }

  const missing = block.exercises.filter((e) => !e.trackReps || e.trackReps.slice(0, tracks.length).some((r) => !r));
  if (missing.length > 0) {
    problems.push(`${where}: Jede Übung braucht 'trackReps' mit ${tracks.length} Werten (fehlt bei: ${missing.map((e) => e.name).join(', ')}).`);
  }

  const runs = tracks.map((t) => parseAmount(t.run)?.n ?? null);
  if (runs[0] !== null && runs[0] === runs[1]) {
    problems.push(`${where}: Die Varianten brauchen unterschiedliche Laufdistanzen ('run'), sonst sind es keine Lauf- vs. Kraft-Varianten.`);
  }

  // Faktor je Station (Variante 2 / Variante 1), nur bei gleicher Einheit
  const ratios: number[] = [];
  for (const e of block.exercises) {
    const a = parseAmount(e.trackReps?.[0]);
    const b = parseAmount(e.trackReps?.[1]);
    if (!a || !b || a.n <= 0 || a.unit !== b.unit) continue;
    ratios.push(b.n / a.n);
  }
  if (ratios.length >= 3) {
    const min = Math.min(...ratios);
    const max = Math.max(...ratios);
    if (max - min < 0.05) {
      const f = ratios[0];
      problems.push(
        Math.abs(f - 2) < 0.05
          ? `${where}: Die Reps der zweiten Variante sind überall einfach verdoppelt. Leite die Mehrarbeit pro Station aus dem Zeitbudget (eingesparte Laufzeit), dem Tempo der Übung und der lokalen Ermüdung ab – je Station ein anderer Faktor.`
          : `${where}: Alle Stationen sind mit demselben Faktor (×${f.toFixed(2)}) skaliert. Skaliere je Übung passend zu Tempo und Ermüdung unterschiedlich.`
      );
    }
  }

  const est = tracks.map((t) => parseMinutes(t.estimate));
  if (est[0] === null || est[1] === null) {
    problems.push(`${where}: Gib für jede Variante 'estimate' an (geschätzte Gesamtdauer inkl. Laufen, z.B. "~32\`").`);
  } else {
    const hi = Math.max(est[0], est[1]);
    const lo = Math.min(est[0], est[1]);
    if (hi > 0 && (hi - lo) / hi > 0.12) {
      problems.push(`${where}: Die Varianten dauern unterschiedlich lang (${tracks[0].estimate} vs. ${tracks[1].estimate}). Gleiche die Reps so an, dass beide gleich fordernd sind (max. 10 % Unterschied).`);
    }
  }
  return problems;
};
