import { BLOCK_TYPES, BlockType, Exercise, PartnerMode, WorkoutBlock, WorkoutSection } from '../types';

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
export const normalizeBlock = (
  raw: any,
  repairExercise: (ex: any) => Exercise = (ex) => ex as Exercise
): WorkoutBlock | null => {
  if (!raw || typeof raw !== 'object') return null;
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

/**
 * Grobe Hoehen-Gewichtung eines Blocks fuer die Poster-Dichte.
 * Phase 1: entspricht der Uebungsanzahl (+1 fuer Kopfzeile), damit sich das
 * heutige Layout nicht aendert. Spaetere Blocktypen geben hier mehr/weniger zurueck.
 */
export const estimateBlockWeight = (block: WorkoutBlock): number => {
  const base = block.exercises.length;
  const hasHeader = Boolean(block.label || block.rounds || block.workTime || block.timeCap || block.repScheme);
  return base + (hasHeader ? 1 : 0);
};

export const estimateSectionWeight = (section: WorkoutSection | null | undefined): number =>
  getSectionBlocks(section).reduce((sum, b) => sum + estimateBlockWeight(b), 0);
