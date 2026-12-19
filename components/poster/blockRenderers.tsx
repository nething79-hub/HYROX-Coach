import React from 'react';
import { BlockType, Exercise, WorkoutBlock, WorkoutPlan, WorkoutSection } from '../../types';
import { describeBlock, getBlockOffsets, getSectionBlocks } from '../../utils/blocks';
import { STATION_COLOR_NAMES, TRACK_COLORS, resolveTrackColor } from '../../utils/tracks';
import { adjustRepsString, getWeightToDisplay } from '../../utils/exerciseFormat';
import { ChevronUpIcon, ChevronDownIcon, InfoIcon, PlusIcon, RefreshCwIcon, TrashIcon } from '../Icons';

/**
 * Block-Registry fuer das Athlete Poster.
 *
 * Jeder Blocktyp (siehe types.ts -> BlockType) bekommt hier seine eigene
 * Darstellung. Neue Darstellungen werden in BLOCK_RENDERERS eingetragen,
 * ohne das Poster selbst anzufassen. Ein schlichter list-Block ohne
 * Zusatzinfos sieht exakt aus wie die bisherige Poster-Liste.
 */

export type PosterSectionKey = 'workout1' | 'workout2';

/** Layout-Klassen, die das Poster je nach Dichte berechnet. */
export interface PosterBlockStyles {
  listSpacing: string;
  weightFontSize: string;
  listGridStyle: string;
  repsStyle: string;
  nameStyle: string;
  /** Schriftgroesse fuer Block-Ueberschriften (z.B. "text-lg") */
  accentSize: string;
}

/** Alles, was ein Block-Renderer vom Poster braucht. */
export interface PosterBlockContext {
  sectionKey: PosterSectionKey;
  /** Praefix fuer Tooltip-IDs, z.B. "w1" */
  tooltipPrefix: string;
  /** Titel des Abschnitts – Block-Titel, die darin schon vorkommen, werden nicht doppelt gezeigt */
  sectionTitle?: string;
  styles: PosterBlockStyles;
  isRx: boolean;
  isEditing: boolean;
  swapping: string | null;
  activeTooltip: string | null;
  setActiveTooltip: (id: string | null) => void;
  onSwap?: (section: PosterSectionKey, index: number) => void;
  onRepUpdate?: (section: PosterSectionKey, index: number, newReps: string) => void;
  updateExercise: (sectionKey: keyof WorkoutPlan, index: number, field: keyof Exercise, val: string) => void;
  removeExercise: (sectionKey: keyof WorkoutPlan, index: number) => void;
  /** Ersetzt einen ganzen Block (Index in getSectionBlocks) – fuer Block-Editoren wie tracks */
  updateBlock?: (sectionKey: PosterSectionKey, blockIndex: number, block: WorkoutBlock) => void;
}

export interface BlockRendererProps {
  block: WorkoutBlock;
  /** Index der ersten Uebung dieses Blocks in section.exercises */
  offset: number;
  /** Index des Blocks in getSectionBlocks(section) */
  blockIndex: number;
  ctx: PosterBlockContext;
}

// ---------------------------------------------------------------------------
// Eine Uebungszeile (identisch zur bisherigen Darstellung im Poster)
// ---------------------------------------------------------------------------

export const ExerciseRow: React.FC<{ ex: Exercise; index: number; ctx: PosterBlockContext; slotLabel?: string }> = ({ ex, index: i, ctx, slotLabel }) => {
  const { sectionKey, tooltipPrefix, styles, isRx, isEditing, swapping, activeTooltip, setActiveTooltip, onSwap, onRepUpdate, updateExercise, removeExercise } = ctx;
  const isSwapping = swapping === `${sectionKey}-${i}`;
  const tooltipId = `${tooltipPrefix}-${i}`;

  return (
    <li className={`group/item relative ${styles.listGridStyle}`}>
      {/* Reps */}
      <div className={`${styles.repsStyle} flex items-center justify-end gap-1 relative group/reps`}>
        {isEditing ? (
          <input
            value={ex.reps}
            onChange={(e) => updateExercise(sectionKey, i, 'reps', e.target.value)}
            className="bg-transparent border-b border-gray-700 focus:border-white outline-none w-full text-right"
          />
        ) : onRepUpdate ? (
          <>
            <div className="flex flex-col opacity-0 group-hover/reps:opacity-100 [@media(hover:none)]:opacity-100 transition-opacity absolute right-full mr-1 z-20 bg-black/90 rounded border border-gray-700 hide-on-export">
              <button onClick={(e) => { e.stopPropagation(); onRepUpdate(sectionKey, i, adjustRepsString(ex.reps, true)); }} aria-label="Wiederholungen erhöhen" className="w-9 h-9 min-w-[36px] min-h-[36px] flex items-center justify-center hover:text-hyrox-yellow text-gray-400 focus-visible:ring-1 focus-visible:ring-hyrox-yellow focus-visible:outline-none"><ChevronUpIcon className="w-3.5 h-3.5" /></button>
              <button onClick={(e) => { e.stopPropagation(); onRepUpdate(sectionKey, i, adjustRepsString(ex.reps, false)); }} aria-label="Wiederholungen verringern" className="w-9 h-9 min-w-[36px] min-h-[36px] flex items-center justify-center hover:text-hyrox-yellow text-gray-400 focus-visible:ring-1 focus-visible:ring-hyrox-yellow focus-visible:outline-none"><ChevronDownIcon className="w-3.5 h-3.5" /></button>
            </div>
            <span>{!isRx && ex.repsScaled ? ex.repsScaled : ex.reps}</span>
          </>
        ) : (
          <span>{!isRx && ex.repsScaled ? ex.repsScaled : ex.reps}</span>
        )}
      </div>

      <div className={`${styles.nameStyle} flex items-center justify-between`}>
        {isEditing ? (
          <div className="flex flex-grow gap-2">
            <input
              value={ex.name}
              onChange={(e) => updateExercise(sectionKey, i, 'name', e.target.value)}
              className="bg-transparent border-b border-gray-700 focus:border-white outline-none w-full"
            />
            <input
              value={ex.weight || ''}
              onChange={(e) => updateExercise(sectionKey, i, 'weight', e.target.value)}
              placeholder="kg"
              className="bg-transparent border-b border-gray-700 focus:border-white outline-none w-12 text-xs"
            />
            <button onClick={() => removeExercise(sectionKey, i)} aria-label="Übung entfernen" className="text-red-500 hover:text-red-400 focus-visible:ring-2 focus-visible:ring-hyrox-yellow focus-visible:outline-none rounded"><TrashIcon className="w-4 h-4" /></button>
          </div>
        ) : isSwapping ? (
          <span className="animate-pulse">Tausche...</span>
        ) : (
          <>
            <div className="flex items-center gap-1 group/info relative min-w-0">
              {slotLabel && (
                <span className="font-display text-hyrox-yellow/90 uppercase tracking-wider text-[0.8em] leading-none mr-0.5 whitespace-nowrap">{slotLabel}</span>
              )}
              <span className="break-words min-w-0">{ex.name}</span>
              {ex.techniqueCue && (
                <div className="relative flex items-center hide-on-export">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setActiveTooltip(activeTooltip === tooltipId ? null : tooltipId);
                    }}
                    aria-label="Technik-Tipp anzeigen"
                    className="w-9 h-9 min-w-[36px] min-h-[36px] flex items-center justify-center text-gray-500 hover:text-hyrox-yellow cursor-pointer -ml-2"
                  >
                    <InfoIcon className="w-3.5 h-3.5" />
                  </button>
                  <div className={`absolute left-1/2 -translate-x-1/2 bottom-full mb-2 w-52 p-2.5 bg-gray-900 border border-gray-700 text-xs text-gray-200 rounded shadow-xl transition-opacity z-50 ${
                    activeTooltip === tooltipId ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none group-hover/info:opacity-100'
                  }`}>
                    <span className="font-bold text-hyrox-yellow block mb-0.5">Technik:</span>
                    {ex.techniqueCue}
                  </div>
                </div>
              )}
            </div>
            <div className="flex items-center gap-2 ml-auto pl-2">
              {(() => {
                const w = getWeightToDisplay(ex.weight, ex.weightScaled, isRx);
                return w ? <span className={`font-mono text-gray-400 text-right whitespace-nowrap ${styles.weightFontSize}`}>{w}</span> : null;
              })()}
              {!isEditing && !isSwapping && onSwap && (
                <button
                  onClick={(e) => { e.stopPropagation(); onSwap(sectionKey, i); }}
                  className="hide-on-export text-gray-400 hover:text-hyrox-yellow opacity-0 group-hover/item:opacity-100 [@media(hover:none)]:opacity-100 transition-opacity min-w-[36px] min-h-[36px] w-9 h-9 flex items-center justify-center focus-visible:ring-2 focus-visible:ring-hyrox-yellow focus-visible:outline-none rounded"
                  title="Übung tauschen"
                  aria-label="Übung tauschen"
                >
                  <RefreshCwIcon className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </>
        )}
      </div>
    </li>
  );
};

// ---------------------------------------------------------------------------
// Renderer
// ---------------------------------------------------------------------------

/** Kopfzeile eines Blocks: Titel, hervorgehobener Wert und kleine Infos. */
const BlockHeader: React.FC<{ block: WorkoutBlock; ctx: PosterBlockContext; showHighlight?: boolean }> = ({ block, ctx, showHighlight = true }) => {
  const d = describeBlock(block);
  // "RACE SIM" unter "HYROX RACE SIM (FOR TIME)" ist doppelt -> Block-Titel weglassen (ausser bei hervorgehobenem Wert wie "AMRAP 12`")
  const norm = (t: string) => t.toLowerCase().replace(/[^a-z0-9äöüß]+/g, ' ').trim();
  if (d.title && !d.highlight && ctx.sectionTitle && norm(ctx.sectionTitle).includes(norm(d.title))) {
    d.title = undefined;
  }
  if (!d.title && d.chips.length === 0 && !(showHighlight && d.highlight)) return null;
  return (
    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 mt-1 min-w-0 max-w-full">
      {d.title && (
        <span className={`font-display font-bold uppercase tracking-wider text-white leading-none ${ctx.styles.accentSize}`}>{d.title}</span>
      )}
      {showHighlight && d.highlight && (
        <span className={`font-display font-bold text-hyrox-yellow leading-none ${ctx.styles.accentSize}`}>{d.highlight}</span>
      )}
      {d.chips.map((chip, i) => (
        <span key={i} className={`tracking-wide text-white/70 whitespace-nowrap ${ctx.styles.weightFontSize}`}>
          {i > 0 || d.title || (showHighlight && d.highlight) ? <span className="text-hyrox-yellow mr-1.5">•</span> : null}
          {chip}
        </span>
      ))}
    </div>
  );
};

const BlockNote: React.FC<{ block: WorkoutBlock; ctx: PosterBlockContext }> = ({ block, ctx }) =>
  block.note ? (
    <p className={`italic text-white/60 mt-0.5 break-words ${ctx.styles.weightFontSize}`}>{block.note}</p>
  ) : null;

const ExerciseList: React.FC<{ block: WorkoutBlock; offset: number; ctx: PosterBlockContext; slotLabels?: (string | undefined)[] }> = ({ block, offset, ctx, slotLabels }) => (
  <ul className={`${ctx.styles.listSpacing} pl-1 ml-1 mt-1 list-none`}>
    {block.exercises.map((ex, j) => (
      <ExerciseRow key={offset + j} ex={ex} index={offset + j} ctx={ctx} slotLabel={slotLabels?.[j]} />
    ))}
  </ul>
);

/**
 * Klassische Liste: genau die bisherige Poster-Darstellung.
 * Hat der Block Zusatzinfos (Label, Runden, Partner-Modus ...), erscheint darueber eine Kopfzeile.
 */
export const ListBlock: React.FC<BlockRendererProps> = ({ block, offset, ctx }) => (
  <>
    <BlockHeader block={block} ctx={ctx} />
    <BlockNote block={block} ctx={ctx} />
    <ExerciseList block={block} offset={offset} ctx={ctx} />
  </>
);

/**
 * EMOM / Intervalle.
 * Ohne Pausenzeit (EMOM) mit mehreren Uebungen: rotierende Minuten -> "M1", "M2" vor den Uebungen.
 */
export const IntervalBlock: React.FC<BlockRendererProps> = ({ block, offset, ctx }) => {
  const rotating = !block.restTime && block.exercises.length > 1;
  const slotLabels = rotating ? block.exercises.map((_, j) => `M${j + 1}`) : undefined;
  return (
    <>
      <BlockHeader block={block} ctx={ctx} />
      <BlockNote block={block} ctx={ctx} />
      <ExerciseList block={block} offset={offset} ctx={ctx} slotLabels={slotLabels} />
    </>
  );
};

/** AMRAP: Zeit gross hervorgehoben, Uebungen im Rahmen. */
export const AmrapBlock: React.FC<BlockRendererProps> = ({ block, offset, ctx }) => (
  <div className="mt-1 border-l-2 border-hyrox-yellow pl-2 pr-1 py-0.5 bg-white/[0.03] rounded-r-sm min-w-0">
    <BlockHeader block={block} ctx={ctx} />
    <BlockNote block={block} ctx={ctx} />
    <ExerciseList block={block} offset={offset} ctx={ctx} />
  </div>
);

/** Rep-Schema (21-15-9): Stufen als Leiste, darunter die Uebungen. */
export const LadderBlock: React.FC<BlockRendererProps> = ({ block, offset, ctx }) => {
  const d = describeBlock(block);
  return (
    <>
      <BlockHeader block={block} ctx={ctx} />
      {d.ladder.length > 0 && (
        <div className="flex flex-wrap items-center gap-1 mt-1 pl-1 ml-1">
          {d.ladder.map((step, i) => (
            <React.Fragment key={i}>
              {i > 0 && <span className="text-hyrox-yellow/70 text-xs leading-none">›</span>}
              <span className={`font-display font-bold text-black bg-hyrox-yellow rounded-sm px-1.5 leading-tight ${ctx.styles.accentSize}`}>{step}</span>
            </React.Fragment>
          ))}
        </div>
      )}
      <BlockNote block={block} ctx={ctx} />
      <ExerciseList block={block} offset={offset} ctx={ctx} />
    </>
  );
};

/** Buy-in / Cash-out: abgesetzt mit gestricheltem Rahmen. */
export const BuyInBlock: React.FC<BlockRendererProps> = ({ block, offset, ctx }) => (
  <div className="mt-1 border border-dashed border-white/25 rounded-sm px-2 py-0.5 min-w-0">
    <BlockHeader block={block} ctx={ctx} />
    <BlockNote block={block} ctx={ctx} />
    <ExerciseList block={block} offset={offset} ctx={ctx} />
  </div>
);

/**
 * Zwei Varianten (tracks): Stations-Tabelle mit einer Spalte je Variante.
 * Kopf: Variantenname (farbig) + Laufdistanz. Zeilen: Stationsfarbe, Uebung, Reps je Variante, Gewicht.
 * Im Editiermodus sind Varianten, Stationen und Reps direkt bearbeitbar.
 */
export const TracksBlock: React.FC<BlockRendererProps> = ({ block, offset, blockIndex, ctx }) => {
  const tracks = block.tracks || [];
  const { styles, isEditing, isRx, onSwap, swapping, sectionKey } = ctx;
  const perTrackWeights = block.exercises.some((e) => e.trackWeights?.some(Boolean));
  const canEdit = isEditing && Boolean(ctx.updateBlock);

  const cols = canEdit
    ? `58px minmax(0,1fr) repeat(${tracks.length}, 52px) 70px 22px`
    : `10px minmax(0,1fr) repeat(${tracks.length}, minmax(38px, auto))${perTrackWeights ? '' : ' auto'}`;

  const emit = (next: WorkoutBlock) => ctx.updateBlock && ctx.updateBlock(sectionKey, blockIndex, next);
  const setTrack = (ti: number, field: 'name' | 'run' | 'profile' | 'estimate', val: string) =>
    emit({
      ...block,
      tracks: tracks.map((t, i) => {
        if (i !== ti) return t;
        const next = { ...t, [field]: val };
        if (field === 'name' && TRACK_COLORS[val]) next.color = val;
        return next;
      }),
    });
  const setEx = (j: number, patch: Partial<Exercise>) =>
    emit({ ...block, exercises: block.exercises.map((e, i) => (i === j ? { ...e, ...patch } : e)) });
  const setTrackRep = (j: number, ti: number, val: string) => {
    const reps = tracks.map((_, i) => block.exercises[j].trackReps?.[i] || '');
    reps[ti] = val;
    setEx(j, ti === 0 ? { trackReps: reps, reps: val } : { trackReps: reps });
  };
  const addStation = () => {
    const used = new Set(block.exercises.map((e) => e.stationColor));
    const color = STATION_COLOR_NAMES.find((c) => !used.has(c)) || 'Rot';
    emit({
      ...block,
      exercises: [...block.exercises, { name: 'Neue Station', reps: '', trackReps: tracks.map(() => ''), weight: '', stationColor: color }],
    });
  };

  const inputBase = 'bg-transparent border-b border-gray-700 focus:border-white outline-none min-w-0';
  const input = `${inputBase} w-full`;
  const headCls = `uppercase tracking-widest font-bold leading-none text-[10px]`;
  const estimates = tracks.filter((t) => t.profile || t.estimate);

  return (
    <div className="mt-1 min-w-0">
      <BlockHeader block={block} ctx={ctx} />
      <BlockNote block={block} ctx={ctx} />

      {/* Kopfzeile: je Variante Name + Laufdistanz */}
      <div className="grid items-end gap-x-2 pb-1 mb-1 mt-1 border-b border-white/20 pl-1 ml-1" style={{ gridTemplateColumns: cols }}>
        <span />
        <span className={`${headCls} text-gray-400`}>Station</span>
        {tracks.map((t, ti) => (
          <div key={ti} className="text-right min-w-0">
            {canEdit ? (
              <div className="flex flex-col gap-0.5">
                <input value={t.name} onChange={(e) => setTrack(ti, 'name', e.target.value)} aria-label="Name der Variante" className={`${input} ${headCls} text-right`} style={{ color: resolveTrackColor(t.color || t.name) }} />
                <input value={t.run || ''} onChange={(e) => setTrack(ti, 'run', e.target.value)} placeholder="400m" aria-label="Laufdistanz" className={`${input} text-[11px] text-white text-right`} />
              </div>
            ) : (
              <>
                <span className={`block ${headCls}`} style={{ color: resolveTrackColor(t.color || t.name) }}>{t.name}</span>
                {t.run && <span className="block text-[11px] font-bold text-white whitespace-nowrap leading-tight">{t.run}</span>}
              </>
            )}
          </div>
        ))}
        {(canEdit || !perTrackWeights) && <span className={`${headCls} text-gray-400 text-right`}>{canEdit ? 'F | M kg' : 'kg'}</span>}
        {canEdit && <span />}
      </div>

      {/* Stationen */}
      <ul className={`${styles.listSpacing} pl-1 ml-1 list-none`}>
        {block.exercises.map((ex, j) => {
          const flat = offset + j;
          const isSwapping = swapping === `${sectionKey}-${flat}`;
          const weight = getWeightToDisplay(ex.weight, ex.weightScaled, isRx);
          return (
            <li key={flat} className="group/item grid items-baseline gap-x-2" style={{ gridTemplateColumns: cols }}>
              {canEdit ? (
                <select
                  value={ex.stationColor || ''}
                  onChange={(e) => setEx(j, { stationColor: e.target.value })}
                  aria-label="Stationsfarbe"
                  className="bg-black border border-gray-700 rounded text-[11px] text-white py-0.5 min-w-0"
                  style={{ borderLeft: `4px solid ${resolveTrackColor(ex.stationColor)}` }}
                >
                  <option value="">–</option>
                  {Object.keys(TRACK_COLORS).map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              ) : (
                <span className="inline-block w-2.5 h-2.5 rounded-full border border-white/30 self-center" style={{ backgroundColor: ex.stationColor ? resolveTrackColor(ex.stationColor) : 'transparent' }} />
              )}

              {canEdit ? (
                <input value={ex.name} onChange={(e) => setEx(j, { name: e.target.value })} aria-label="Übung" className={`${input} ${styles.nameStyle}`} />
              ) : (
                <div className={`${styles.nameStyle} flex items-center gap-1 min-w-0`}>
                  <span className="break-words min-w-0">{isSwapping ? <span className="animate-pulse">Tausche...</span> : ex.name}</span>
                  {!isSwapping && onSwap && (
                    <button
                      onClick={(e) => { e.stopPropagation(); onSwap(sectionKey, flat); }}
                      className="hide-on-export text-gray-400 hover:text-hyrox-yellow opacity-0 group-hover/item:opacity-100 [@media(hover:none)]:opacity-100 transition-opacity w-7 h-7 flex items-center justify-center flex-shrink-0"
                      title="Übung tauschen"
                      aria-label="Übung tauschen"
                    >
                      <RefreshCwIcon className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              )}

              {tracks.map((_, ti) =>
                canEdit ? (
                  <input key={ti} value={ex.trackReps?.[ti] || ''} onChange={(e) => setTrackRep(j, ti, e.target.value)} aria-label={`Reps ${tracks[ti].name}`} className={`${input} ${styles.repsStyle}`} />
                ) : (
                  <span key={ti} className={`${styles.repsStyle} whitespace-nowrap leading-tight`}>
                    {ex.trackReps?.[ti] || '–'}
                    {perTrackWeights && ex.trackWeights?.[ti] && (
                      <span className={`block font-mono text-gray-400 ${styles.weightFontSize}`}>{ex.trackWeights[ti]}</span>
                    )}
                  </span>
                )
              )}

              {canEdit ? (
                <input value={ex.weight || ''} onChange={(e) => setEx(j, { weight: e.target.value })} placeholder="12 | 20 kg" aria-label="Gewicht" className={`${input} text-[11px] text-gray-300 text-right`} />
              ) : !perTrackWeights ? (
                <span className={`font-mono text-gray-400 text-right whitespace-nowrap ${styles.weightFontSize}`}>{weight || ''}</span>
              ) : null}

              {canEdit && (
                <button onClick={() => ctx.removeExercise(sectionKey, flat)} aria-label="Station entfernen" className="text-red-500 hover:text-red-400">
                  <TrashIcon className="w-4 h-4" />
                </button>
              )}
            </li>
          );
        })}
      </ul>

      {canEdit ? (
        <div className="mt-2 space-y-1.5 pl-1 ml-1">
          {tracks.map((t, ti) => (
            <div key={ti} className="flex items-center gap-2 text-[11px]">
              <span className="font-bold uppercase w-12 flex-shrink-0" style={{ color: resolveTrackColor(t.color || t.name) }}>{t.name}</span>
              <input value={t.profile || ''} onChange={(e) => setTrack(ti, 'profile', e.target.value)} placeholder="Lauf-lastig" aria-label="Charakter" className={`${inputBase} flex-1 text-gray-300`} />
              <input value={t.estimate || ''} onChange={(e) => setTrack(ti, 'estimate', e.target.value)} placeholder="~32`" aria-label="Geschätzte Dauer" className={`${inputBase} text-gray-300 w-16 flex-shrink-0`} />
            </div>
          ))}
          <button onClick={addStation} className="w-full flex items-center justify-center gap-1 text-xs text-gray-500 border border-dashed border-gray-700 rounded py-1 hover:text-white hover:border-gray-500 transition-colors">
            <PlusIcon className="w-3 h-3" /> Station
          </button>
        </div>
      ) : (
        tracks.some((t) => t.run) && (
          <p className={`text-white/60 mt-1 pl-1 ml-1 break-words ${styles.weightFontSize}`}>
            Vor jeder Station laufen
            {estimates.length > 0 &&
              ` · ${estimates.map((t) => [t.name, t.profile, t.estimate].filter(Boolean).join(' ')).join(' · ')}`}
          </p>
        )
      )}
    </div>
  );
};

/**
 * Registry: Blocktyp -> Renderer.
 * partner und stations nutzen vorerst die Liste mit Kopfzeile (eigene Darstellung folgt in Phase 5).
 */
export const BLOCK_RENDERERS: Record<BlockType, React.FC<BlockRendererProps>> = {
  list: ListBlock,
  interval: IntervalBlock,
  amrap: AmrapBlock,
  ladder: LadderBlock,
  partner: ListBlock,
  stations: ListBlock,
  buyin: BuyInBlock,
  tracks: TracksBlock,
};

/**
 * Zeichnet alle Blocks eines Abschnitts.
 * Im Editiermodus wird bewusst die flache Liste bearbeitet (ein Listen-Block),
 * damit Hinzufuegen/Loeschen weiter ueber section.exercises laeuft.
 */
export const PosterSectionBlocks: React.FC<{ section: WorkoutSection; ctx: PosterBlockContext }> = ({ section, ctx }) => {
  const blocks = getSectionBlocks(section);
  const offsets = getBlockOffsets(blocks);
  if (ctx.isEditing) {
    // tracks-Blocks haben einen eigenen Editor (Reps je Variante); alles andere bleibt eine bearbeitbare Liste.
    if (ctx.updateBlock && blocks.some((b) => b.type === 'tracks')) {
      return (
        <>
          {blocks.map((block, bi) =>
            block.type === 'tracks' ? (
              <TracksBlock key={bi} block={block} offset={offsets[bi]} blockIndex={bi} ctx={ctx} />
            ) : (
              <ListBlock key={bi} block={block} offset={offsets[bi]} blockIndex={bi} ctx={ctx} />
            )
          )}
        </>
      );
    }
    return <ListBlock block={{ type: 'list', exercises: section.exercises }} offset={0} blockIndex={0} ctx={ctx} />;
  }
  return (
    <>
      {blocks.map((block, bi) => {
        const Renderer = BLOCK_RENDERERS[block.type] || ListBlock;
        return <Renderer key={bi} block={block} offset={offsets[bi]} blockIndex={bi} ctx={ctx} />;
      })}
    </>
  );
};
