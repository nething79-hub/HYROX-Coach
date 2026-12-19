import { BLOCK_TYPES, BlockTrack, BlockType, Exercise, PartnerMode, WorkoutBlock, WorkoutSection } from '../types';
import { DEFAULT_TRACKS, formatTrackReps, formatTracksSummary, normalizeTrackExercise, normalizeTracks, stripTrackFields } from './tracks';

/**
 * Hilfsfunktionen fuer das Block-Modell.
 *
 * Grundregel: `section.exercises` ist immer die flache Sicht auf alle Blocks.
 * Alte Workouts (History, manuelle Plaene) haben keine `blocks` und werden
 * hier automatisch als ein einzelner `list`-Block interpretiert.
 */

const PARTNER_MODES: PartnerMode[] = ['ygig', 'split', 'synchro'];

export const isBlockType = (val: unknown): val is BlockType =>
  typeof val === 'string' && (BLOCK_TYPES as string[]).includes(val);

/** Liefert die Blocks eines Abschnitts. Ohne `blocks` -> ein `list`-Block aus `exercises`. */
export const getSectionBlocks = (section: WorkoutSection | null | undefined): WorkoutBlock[] => {
  if (!section) return [];
  if (Array.isArray(section.blocks) && section.blocks.length > 0) {
    return section.blocks;
  }
  return [{ type: 'list', exercises: Array.isArray(section.exercises) ? section.exercises : [] }];
};

/** Haengt die Uebungen aller Blocks aneinander. */
export const flattenBlocks = (blocks: WorkoutBlock[]): Exercise[] =>
  blocks.flatMap((b) => (Array.isArray(b.exercises) ? b.exercises : []));

/**
 * Startindex jedes Blocks in der flachen Uebungsliste.
 * Damit koennen Swap/Rep-Buttons weiterhin mit `section.exercises[index]` arbeiten.
 */
export const getBlockOffsets = (blocks: WorkoutBlock[]): number[] => {
  const offsets: number[] = [];
  let acc = 0;
  for (const b of blocks) {
    offsets.push(acc);
    acc += Array.isArray(b.exercises) ? b.exercises.length : 0;
  }
  return offsets;
};

/** Ein Abschnitt ist "strukturiert", sobald er mehr als einen schlichten Listen-Block hat. */
export const hasStructuredBlocks = (section: WorkoutSection | null | undefined): boolean => {
  const blocks = getSectionBlocks(section);
  return blocks.length > 1 || (blocks.length === 1 && blocks[0].type !== 'list');
};

const optString = (val: unknown, maxLen = 60): string | undefined => {
  if (typeof val === 'number' && Number.isFinite(val)) return String(val);
  if (typeof val !== 'string') return undefined;
  const t = val.trim().slice(0, maxLen);
  return t.length > 0 ? t : undefined;
};

/**
 * Bringt einen (z.B. von der KI gelieferten) Block in eine gueltige Form.
 * Unbekannte Typen werden zu `list`, leere Felder entfallen.
 * `repairExercise` kann von aussen mitgegeben werden (Server nutzt seine eigene Reparatur).
 */
const BLOCK_FIELDS = ['label', 'rounds', 'workTime', 'restTime', 'timeCap', 'repScheme', 'partnerMode', 'note'] as const;
const EMBEDDED_BLOCK_FIELD_RE = new RegExp(`[\`"']?\\b(${BLOCK_FIELDS.join('|')})\\b[\`"']?\\s*:`, 'gi');

/**
 * Repariert Feld-Lecks der KI in Block-Feldern, z.B.
 * workTime: "8`\n  restTime: 1`"  -> workTime "8`", restTime "1`"
 * workTime: "6`\n  note: All"     -> workTime "6`", note "All"
 */
const repairBlockFieldLeaks = (raw: any): any => {
  const out: any = { ...raw };
  for (const field of BLOCK_FIELDS) {
    const val = raw[field];
    if (typeof val !== 'string') continue;
    EMBEDDED_BLOCK_FIELD_RE.lastIndex = 0;
    const matches = [...val.matchAll(EMBEDDED_BLOCK_FIELD_RE)];
    if (matches.length === 0) {
      out[field] = val.replace(/\s*\n\s*/g, ' ').trim();
      continue;
    }
    out[field] = val.slice(0, matches[0].index).replace(/[\s,;]+$/, '').trim();
    matches.forEach((m, i) => {
      const key = BLOCK_FIELDS.find((f) => f.toLowerCase() === m[1].toLowerCase());
      const end = i + 1 < matches.length ? matches[i + 1].index : val.length;
      const extracted = val.slice((m.index ?? 0) + m[0].length, end).replace(/^[\s"']+|[\s"',;]+$/g, '');
      if (key && extracted && !(typeof out[key] === 'string' && out[key].trim())) out[key] = extracted;
    });
  }
  return out;
};

export const normalizeBlock = (
  rawInput: any,
  repairExercise: (ex: any) => Exercise = (ex) => ex as Exercise
): WorkoutBlock | null => {
  if (!rawInput || typeof rawInput !== 'object') return null;
  const raw = repairBlockFieldLeaks(rawInput);
  const exercises: Exercise[] = Array.isArray(raw.exercises)
    ? raw.exercises.filter((e: any) => e && typeof e === 'object').map(repairExercise)
    : [];

  const block: WorkoutBlock = {
    type: isBlockType(raw.type) ? raw.type : 'list',
    exercises,
  };

  const label = optString(raw.label, 80);
  const rounds = optString(raw.rounds, 30);
  const workTime = optString(raw.workTime, 20);
  const restTime = optString(raw.restTime, 20);
  const timeCap = optString(raw.timeCap, 20);
  const repScheme = optString(raw.repScheme, 60);
  const note = optString(raw.note, 200);

  if (label) block.label = label;
  if (rounds) block.rounds = rounds;
  if (workTime) block.workTime = workTime;
  if (restTime) block.restTime = restTime;
  if (timeCap) block.timeCap = timeCap;
  if (repScheme) block.repScheme = repScheme;
  if (note) block.note = note;
  if (PARTNER_MODES.includes(raw.partnerMode)) block.partnerMode = raw.partnerMode;

  // Zwei Varianten: Varianten saeubern, Reps je Variante auf die Anzahl bringen
  if (block.type === 'tracks') {
    let tracks = normalizeTracks(raw.tracks);
    if (tracks.length < 2 && block.exercises.some((e) => Array.isArray(e.trackReps) && e.trackReps.length >= 2)) {
      tracks = DEFAULT_TRACKS.map((t) => ({ ...t }));
    }
    if (tracks.length >= 2) {
      block.tracks = tracks;
      block.exercises = block.exercises.map((e) => normalizeTrackExercise(e, tracks.length));
    } else {
      block.type = 'list';
    }
  }
  if (block.type !== 'tracks') {
    block.exercises = block.exercises.map(stripTrackFields);
  }

  // Ein Block ohne Uebungen ist nur sinnvoll, wenn er wenigstens einen Hinweis traegt.
  if (block.exercises.length === 0 && !block.note && !block.label) return null;
  return block;
};

/**
 * Normalisiert einen Abschnitt: saeubert `blocks` und haelt `exercises` synchron.
 * - Ohne `blocks`: Abschnitt bleibt unveraendert (Legacy).
 * - Mit `blocks`: `exercises` wird aus den Blocks neu aufgebaut.
 */
export const normalizeSectionBlocks = <T extends WorkoutSection>(
  section: T,
  repairExercise?: (ex: any) => Exercise
): T => {
  if (!section || !Array.isArray(section.blocks)) return section;
  const blocks = section.blocks
    .map((b) => normalizeBlock(b, repairExercise))
    .filter((b): b is WorkoutBlock => b !== null);

  if (blocks.length === 0) {
    const { blocks: _drop, ...rest } = section;
    return rest as T;
  }
  return { ...section, blocks, exercises: flattenBlocks(blocks) };
};

/**
 * Wendet eine Aenderung an der flachen Uebungsliste auch auf die Blocks an.
 * Wird gebraucht, wenn Swap oder Rep-Buttons `exercises[index]` aendern.
 */
export const replaceExerciseInSection = <T extends WorkoutSection>(
  section: T,
  flatIndex: number,
  next: Exercise
): T => {
  const exercises = section.exercises.map((ex, i) => (i === flatIndex ? next : ex));
  if (!Array.isArray(section.blocks) || section.blocks.length === 0) {
    return { ...section, exercises };
  }
  const offsets = getBlockOffsets(section.blocks);
  const blocks = section.blocks.map((b, bi) => {
    const start = offsets[bi];
    const end = start + b.exercises.length;
    if (flatIndex < start || flatIndex >= end) return b;
    return { ...b, exercises: b.exercises.map((ex, i) => (start + i === flatIndex ? next : ex)) };
  });
  return { ...section, exercises, blocks };
};

/** Entfernt eine Uebung (flacher Index) aus `exercises` und dem passenden Block. Leere Blocks entfallen. */
export const removeExerciseFromSection = <T extends WorkoutSection>(section: T, flatIndex: number): T => {
  const exercises = section.exercises.filter((_, i) => i !== flatIndex);
  if (!Array.isArray(section.blocks) || section.blocks.length === 0) {
    return { ...section, exercises };
  }
  const offsets = getBlockOffsets(section.blocks);
  const blocks = section.blocks
    .map((b, bi) => {
      const start = offsets[bi];
      if (flatIndex < start || flatIndex >= start + b.exercises.length) return b;
      return { ...b, exercises: b.exercises.filter((_, i) => start + i !== flatIndex) };
    })
    .filter((b) => b.exercises.length > 0 || b.note || b.label);
  return { ...section, exercises, blocks };
};

/** Haengt eine Uebung an `exercises` und an den letzten Block an. */
export const appendExerciseToSection = <T extends WorkoutSection>(section: T, ex: Exercise): T => {
  const exercises = [...section.exercises, ex];
  if (!Array.isArray(section.blocks) || section.blocks.length === 0) {
    return { ...section, exercises };
  }
  const blocks = section.blocks.map((b, bi) =>
    bi === section.blocks!.length - 1 ? { ...b, exercises: [...b.exercises, ex] } : b
  );
  return { ...section, exercises, blocks };
};

/**
 * Verschiebt eine Uebung in der flachen Liste. Die Blockgroessen bleiben gleich,
 * die Uebungen werden der Reihe nach wieder auf die Blocks verteilt.
 */
export const reorderExercisesInSection = <T extends WorkoutSection>(section: T, from: number, to: number): T => {
  const exercises = [...section.exercises];
  const [moved] = exercises.splice(from, 1);
  if (moved === undefined) return section;
  exercises.splice(to, 0, moved);
  if (!Array.isArray(section.blocks) || section.blocks.length === 0) {
    return { ...section, exercises };
  }
  let cursor = 0;
  const blocks = section.blocks.map((b) => {
    const next = exercises.slice(cursor, cursor + b.exercises.length);
    cursor += b.exercises.length;
    return { ...b, exercises: next };
  });
  return { ...section, exercises, blocks };
};

// ---------------------------------------------------------------------------
// Beschreibung eines Blocks (Kopfzeile auf dem Poster, Coach-Ansicht, Share-Text)
// ---------------------------------------------------------------------------

const PARTNER_LABELS: Record<PartnerMode, string> = {
  ygig: 'YGIG',
  split: 'Split',
  synchro: 'Synchro',
};

/** "3" -> "3 Rounds", "5 Runden" bleibt. */
export const formatRounds = (rounds?: string): string | undefined => {
  if (!rounds) return undefined;
  return /^\d+$/.test(rounds.trim()) ? `${rounds.trim()} Rounds` : rounds.trim();
};

/** "21-15-9", "21 / 15 / 9", "10,8,6" -> ["21","15","9"] */
export const parseRepScheme = (scheme?: string): string[] => {
  if (!scheme) return [];
  // "2-4-6-8..." -> offenes Ende als eigene Stufe "…"
  const open = /(\.\.\.|…|\+)\s*$/.test(scheme.trim());
  const steps = scheme
    .replace(/(\.\.\.|…|\+)\s*$/, "")
    .split(/\s*(?:-|–|—|\/|,|→|>)\s*|\s+/)
    .map((s) => s.trim().replace(/\.+$/, ""))
    .filter(Boolean)
    .slice(0, 12);
  return open && steps.length ? [...steps, "…"] : steps;
};

export interface BlockDescription {
  /** Ueberschrift, z.B. "EMOM", "AMRAP", "Buy-in" (leer = keine Kopfzeile) */
  title?: string;
  /** Hervorgehobener Wert, z.B. die AMRAP-Zeit "12`" */
  highlight?: string;
  /** Kleine Zusatzinfos, z.B. ["40s` on", "20s` off", "8 Rounds"] */
  chips: string[];
  /** Einzelne Stufen eines Rep-Schemas (nur ladder) */
  ladder: string[];
}

export const describeBlock = (block: WorkoutBlock): BlockDescription => {
  const chips: string[] = [];
  const rounds = formatRounds(block.rounds);

  switch (block.type) {
    case 'interval': {
      const hasRest = Boolean(block.restTime);
      const title = block.label || (hasRest ? 'Intervals' : 'EMOM');
      if (block.workTime && hasRest) {
        chips.push(`${block.workTime} on`, `${block.restTime} off`);
      } else if (block.workTime) {
        chips.push(`Every ${block.workTime}`);
      }
      if (rounds) chips.push(rounds);
      return { title, chips, ladder: [] };
    }
    case 'amrap': {
      if (rounds) chips.push(rounds);
      return { title: block.label || 'AMRAP', highlight: block.timeCap, chips, ladder: [] };
    }
    case 'ladder': {
      if (rounds) chips.push(rounds);
      if (block.timeCap) chips.push(`Cap ${block.timeCap}`);
      return { title: block.label || 'For Time', chips, ladder: parseRepScheme(block.repScheme) };
    }
    case 'buyin': {
      return { title: block.label || 'Buy-in', chips, ladder: [] };
    }
    case 'tracks': {
      if (rounds) chips.push(rounds);
      if (block.timeCap) chips.push(`Cap ${block.timeCap}`);
      return { title: block.label, chips, ladder: [] };
    }
    default: {
      // list, partner, stations: Kopfzeile nur wenn Infos vorhanden
      if (block.partnerMode) chips.push(PARTNER_LABELS[block.partnerMode]);
      if (rounds) chips.push(rounds);
      if (block.workTime && block.restTime) chips.push(`${block.workTime} on`, `${block.restTime} off`);
      else if (block.workTime) chips.push(block.workTime);
      if (block.timeCap) chips.push(`Cap ${block.timeCap}`);
      return { title: block.label, chips, ladder: [] };
    }
  }
};

/** Einzeilige Textform, z.B. "EMOM · Every 1` · × 12 Rounds" (fuer Share-Text / Coach-Karte). */
export const describeBlockText = (block: WorkoutBlock): string => {
  const d = describeBlock(block);
  const tracks = block.type === 'tracks' && block.tracks?.length ? formatTracksSummary(block.tracks) : undefined;
  return [d.title, d.highlight, d.ladder.length ? d.ladder.join('-') : undefined, ...d.chips, tracks]
    .filter(Boolean)
    .join(' · ');
};

/**
 * Grobe Hoehen-Gewichtung eines Blocks fuer die Poster-Dichte
 * (Startwert; das Poster misst danach selbst nach und verkleinert bei Bedarf).
 * Ein schlichter list-Block ohne Kopfzeile zaehlt wie bisher nur seine Uebungen.
 */
export const estimateBlockWeight = (block: WorkoutBlock): number => {
  // tracks: nur Tabellenkopf + Zeilen (Titel/Notiz werden auf dem Poster nicht gezeigt)
  if (block.type === 'tracks') return block.exercises.length + 1;
  const d = describeBlock(block);
  let weight = block.exercises.length;
  if (d.title || d.chips.length > 0) weight += 1;
  if (d.ladder.length > 0) weight += 1;
  if (block.type === 'amrap' || block.type === 'buyin') weight += 0.5; // Rahmen
  if (block.note) weight += 0.5;
  return weight;
};

export const estimateSectionWeight = (section: WorkoutSection | null | undefined): number =>
  getSectionBlocks(section).reduce((sum, b) => sum + estimateBlockWeight(b), 0);

/**
 * Textzeilen eines Abschnitts fuer Share-Text u.ae.
 * Legacy-Abschnitte ergeben exakt die bisherigen "- reps name weight"-Zeilen.
 */
export const formatSectionLines = (section: WorkoutSection | null | undefined): string[] => {
  const lines: string[] = [];
  for (const block of getSectionBlocks(section)) {
    const header = describeBlockText(block);
    if (header) lines.push(`[${header}]`);
    if (block.note) lines.push(block.note);
    if (block.type === 'tracks' && block.tracks?.length) {
      for (const e of block.exercises) {
        const weight = e.weight && !e.trackWeights?.some(Boolean) ? ` (${e.weight})` : '';
        lines.push(`- ${e.name}: ${formatTrackReps(block.tracks, e)}${weight}`);
      }
      continue;
    }
    for (const e of block.exercises) lines.push(`- ${e.reps} ${e.name} ${e.weight || ''}`);
  }
  return lines;
};

// ---------------------------------------------------------------------------
// tracks-Blocks (Zwei Varianten)
// ---------------------------------------------------------------------------

/** Varianten des Blocks, in dem die Uebung (flacher Index) steht – sonst undefined. */
export const getExerciseTracks = (
  section: WorkoutSection | null | undefined,
  flatIndex: number
): BlockTrack[] | undefined => {
  if (!section) return undefined;
  const blocks = getSectionBlocks(section);
  const offsets = getBlockOffsets(blocks);
  for (let bi = 0; bi < blocks.length; bi++) {
    const start = offsets[bi];
    if (flatIndex >= start && flatIndex < start + blocks[bi].exercises.length) {
      const b = blocks[bi];
      return b.type === 'tracks' && b.tracks && b.tracks.length > 0 ? b.tracks : undefined;
    }
  }
  return undefined;
};

/** Hat der Abschnitt einen tracks-Block? */
export const hasTracksBlock = (section: WorkoutSection | null | undefined): boolean =>
  getSectionBlocks(section).some((b) => b.type === 'tracks');

/** Ersetzt einen ganzen Block und haelt `exercises` synchron. */
export const replaceBlockInSection = <T extends WorkoutSection>(section: T, blockIndex: number, next: WorkoutBlock): T => {
  const blocks = getSectionBlocks(section).map((b, i) => (i === blockIndex ? next : b));
  return { ...section, blocks, exercises: flattenBlocks(blocks) };
};
