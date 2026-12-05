import React from 'react';
import { BlockType, Exercise, WorkoutBlock, WorkoutPlan, WorkoutSection } from '../../types';
import { getBlockOffsets, getSectionBlocks } from '../../utils/blocks';
import { adjustRepsString, getWeightToDisplay } from '../../utils/exerciseFormat';
import { ChevronUpIcon, ChevronDownIcon, InfoIcon, RefreshCwIcon, TrashIcon } from '../Icons';

/**
 * Block-Registry fuer das Athlete Poster.
 *
 * Jeder Blocktyp (siehe types.ts -> BlockType) bekommt hier seine eigene
 * Darstellung. Phase 1: alle Typen nutzen noch den klassischen Listen-Renderer,
 * damit das Poster exakt wie bisher aussieht. Neue Darstellungen werden in
 * BLOCK_RENDERERS eingetragen, ohne das Poster selbst anzufassen.
 */

export type PosterSectionKey = 'workout1' | 'workout2';

/** Layout-Klassen, die das Poster je nach Dichte berechnet. */
export interface PosterBlockStyles {
  listSpacing: string;
  weightFontSize: string;
  listGridStyle: string;
  repsStyle: string;
  nameStyle: string;
}

/** Alles, was ein Block-Renderer vom Poster braucht. */
export interface PosterBlockContext {
  sectionKey: PosterSectionKey;
  /** Praefix fuer Tooltip-IDs, z.B. "w1" */
  tooltipPrefix: string;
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
}

export interface BlockRendererProps {
  block: WorkoutBlock;
  /** Index der ersten Uebung dieses Blocks in section.exercises */
  offset: number;
  ctx: PosterBlockContext;
}

// ---------------------------------------------------------------------------
// Eine Uebungszeile (identisch zur bisherigen Darstellung im Poster)
// ---------------------------------------------------------------------------

export const ExerciseRow: React.FC<{ ex: Exercise; index: number; ctx: PosterBlockContext }> = ({ ex, index: i, ctx }) => {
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

/** Klassische Liste: genau die bisherige Poster-Darstellung. */
export const ListBlock: React.FC<BlockRendererProps> = ({ block, offset, ctx }) => (
  <ul className={`${ctx.styles.listSpacing} pl-1 ml-1 mt-1 list-none`}>
    {block.exercises.map((ex, j) => (
      <ExerciseRow key={offset + j} ex={ex} index={offset + j} ctx={ctx} />
    ))}
  </ul>
);

/**
 * Registry: Blocktyp -> Renderer.
 * Phase 1: alle Typen fallen auf ListBlock zurueck. In Phase 2 bekommen
 * interval/amrap/ladder/buyin eigene Komponenten, in Phase 5 partner/stations.
 */
export const BLOCK_RENDERERS: Record<BlockType, React.FC<BlockRendererProps>> = {
  list: ListBlock,
  interval: ListBlock,
  amrap: ListBlock,
  ladder: ListBlock,
  partner: ListBlock,
  stations: ListBlock,
  buyin: ListBlock,
};

/**
 * Zeichnet alle Blocks eines Abschnitts.
 * Im Editiermodus wird bewusst die flache Liste bearbeitet (ein Listen-Block),
 * damit Hinzufuegen/Loeschen weiter ueber section.exercises laeuft.
 */
export const PosterSectionBlocks: React.FC<{ section: WorkoutSection; ctx: PosterBlockContext }> = ({ section, ctx }) => {
  if (ctx.isEditing) {
    return <ListBlock block={{ type: 'list', exercises: section.exercises }} offset={0} ctx={ctx} />;
  }
  const blocks = getSectionBlocks(section);
  const offsets = getBlockOffsets(blocks);
  return (
    <>
      {blocks.map((block, bi) => {
        const Renderer = BLOCK_RENDERERS[block.type] || ListBlock;
        return <Renderer key={bi} block={block} offset={offsets[bi]} ctx={ctx} />;
      })}
    </>
  );
};
