import React, { useState, useRef, useEffect, useLayoutEffect, useCallback } from 'react';
import { WorkoutPlan, WorkoutSection, StationInfo, Coach, Exercise, UserPreferences, Focus } from '../types';
import { getAlternativeExercise, askCoachAI } from '../services/geminiService';
import { COACH_IMAGES } from '../utils/constants';
import { TimerIcon, ActivityIcon, FlameIcon, TrophyIcon, CloudSunIcon, UserIcon, ClipboardIcon, ShareIcon, WhatsAppIcon, RefreshCwIcon, MessageCircleIcon, XIcon, GripVerticalIcon, DumbbellIcon, RefreshIcon, ChevronUpIcon, ChevronDownIcon, CheckCircleIcon, Edit2Icon, PlusIcon, TrashIcon, SaveIcon, InfoIcon, PrinterIcon, MaximizeIcon } from './Icons';
import { toPng, toBlob } from 'html-to-image';

interface WorkoutDisplayProps {
  plan: WorkoutPlan;
  onPlanUpdate: (plan: WorkoutPlan) => void;
  onRegenerate: () => void;
  prefs: UserPreferences;
}

// Helper to use a CORS proxy for images as fallback AND optimization
// REMOVED TIMESTAMP: We want the browser to CACHE the proxy result. 
// Adding Date.now() forced a re-fetch every time, causing race conditions in Safari.
const getCorsImageUrl = (url: string) => {
  if (!url) return '';
  if (url.startsWith('/') || url.startsWith('blob:') || url.startsWith('data:') || !url.startsWith('http')) {
    return url;
  }
  // w=800 optimizes file size
  return `https://wsrv.nl/?url=${encodeURIComponent(url)}&output=jpg&w=800&q=80&n=-1`;
};

// Helper logic to adjust reps string intelligently
const adjustRepsString = (str: string, increment: boolean): string => {
  // Regex: Group 1 = Number, Group 2 = Suffix (including space)
  const match = str.match(/^(\d+)(.*)$/); 
  if (!match) return str;
  
  let val = parseInt(match[1]);
  const suffix = match[2]; // keep original spacing
  const suffixClean = suffix.trim().toLowerCase();
  
  let step = 1;
  if (suffixClean.includes('m') && !suffixClean.includes('min')) step = 50; // Distance (m) -> 50 steps
  else if (suffixClean.includes('cal')) step = 5; // Calories -> 5 steps
  else if (suffixClean.includes('s') || suffixClean.includes('min')) step = 5; // Time -> 5 steps
  else step = 1; // Default Reps -> 1 step
  
  val = increment ? val + step : val - step;
  if (val < 0) val = 0;
  
  return `${val}${suffix}`; 
};


// Hook to preload images as Base64
// STRATEGY: PROXY FIRST. 
const useBase64Image = (url: string) => {
  const [src, setSrc] = useState(url); // Default to URL initially
  
  useEffect(() => {
    if (!url || url.startsWith('data:')) return;
    let isMounted = true;
    
    const load = async () => {
      // 1. Force Proxy Immediately. 
      const proxyUrl = getCorsImageUrl(url);
      
      try {
          const response = await fetch(proxyUrl);
          if (response.ok) {
              const blob = await response.blob();
              const reader = new FileReader();
              reader.onloadend = () => {
                if (isMounted && typeof reader.result === 'string') {
                  setSrc(reader.result); // Success: We have a clean base64 string
                }
              };
              reader.readAsDataURL(blob);
              return;
          }
      } catch (e) {
          console.error("Proxy fetch failed", e);
      }

      // 2. Fallback
      if (isMounted) {
          setSrc(proxyUrl); 
      }
    };
    
    load();
    return () => { isMounted = false; };
  }, [url]);

  return src;
};

// --- EQUIPMENT CARD COMPONENT ---
// UPDATED: Dynamic height logic to prevent cutoff
const EquipmentCard = React.forwardRef<HTMLDivElement, { equipment: string[], className?: string }>(({ equipment, className }, ref) => {
    const bgImageSrc = useBase64Image("https://images.unsplash.com/photo-1517836357463-d25dfeac3438?q=80&w=1000&auto=format&fit=crop"); 

    // MODIFIED: 'h-auto' ensures it grows with content. 'min-h' ensures it's never too small.
    const containerClasses = className || "relative w-[500px] min-h-[750px] h-auto";
    
    const imgProps = bgImageSrc.startsWith('data:') ? {} : { crossOrigin: "anonymous" as const };

    return (
        <div ref={ref} className={`${containerClasses} bg-hyrox-black text-white shadow-2xl flex flex-col font-sans`}>
             <img 
                src={bgImageSrc} 
                alt="Gym Background"
                {...imgProps}
                className="absolute inset-0 w-full h-full object-cover grayscale opacity-20 pointer-events-none"
             />
             <div className="absolute inset-0 bg-gradient-to-b from-black/95 via-black/85 to-black/95 pointer-events-none"></div>

             <div className="relative z-10 flex flex-col h-full p-8">
                <div className="border-b-2 border-hyrox-yellow pb-4 mb-6 flex justify-between items-end flex-shrink-0">
                    <div>
                        <h2 className="text-4xl font-display font-bold text-white uppercase tracking-wider leading-none">Equipment</h2>
                        <h3 className="text-xl font-display font-bold text-hyrox-yellow uppercase tracking-widest mt-1">Checklist & Setup</h3>
                    </div>
                    <ClipboardIcon className="w-10 h-10 text-gray-600" />
                </div>

                {/* Main Content: Allowed to grow */}
                <div className="flex-grow">
                    <div className="w-full text-left border-collapse">
                        <div className="bg-gray-800/50 p-2 text-xs font-bold text-gray-400 uppercase tracking-wider border-b border-gray-700">
                            Benötigtes Material (Workout)
                        </div>
                        <div className="flex flex-col">
                            {equipment.length > 0 ? equipment.map((item, idx) => (
                                <div 
                                    key={idx} 
                                    className={`flex items-start gap-3 p-3 border-b border-gray-800/50 ${idx % 2 === 0 ? 'bg-white/5' : 'bg-transparent'}`}
                                >
                                    <div className="text-hyrox-yellow mt-0.5 min-w-[20px]">
                                        <div className="w-4 h-4 border border-hyrox-yellow/50 rounded-sm"></div>
                                    </div>
                                    <span className="text-base font-medium text-gray-200 leading-snug">{item}</span>
                                </div>
                            )) : (
                                <div className="p-4 text-gray-500 italic">Kein spezielles Equipment.</div>
                            )}
                        </div>
                    </div>
                </div>

                {/* Footer: Pushed to bottom, margin top ensures spacing */}
                <div className="mt-8 pt-6 border-t border-gray-800 flex justify-between items-center opacity-70 flex-shrink-0">
                     <div className="flex flex-col">
                        <span className="text-[10px] uppercase tracking-widest font-bold text-gray-500">Coach Assist AI</span>
                        <span className="text-xs text-gray-300">Setup Log</span>
                     </div>
                     <DumbbellIcon className="w-6 h-6 text-hyrox-yellow" />
                </div>
             </div>
        </div>
    );
});

// -- COACH VIEW COMPONENTS --
const RxScaledColumns = ({ ex, large = false }: { ex: Exercise; large?: boolean }) => {
  const rxReps = ex.reps?.trim() || '';
  const rxWeight = ex.weight?.trim() || '';
  const scRepsRaw = ex.repsScaled?.trim() || '';
  const scWeightRaw = ex.weightScaled?.trim() || '';
  const bothScaledEmpty = !scRepsRaw && !scWeightRaw;

  const effectiveScaledReps = scRepsRaw || rxReps;
  const effectiveScaledWeight = scWeightRaw || rxWeight;

  const labelClass = large
    ? 'text-xs font-bold uppercase tracking-wider block mb-1'
    : 'text-[10px] font-black uppercase tracking-wider block mb-1';
  const repsClass = large ? 'text-lg leading-snug break-words' : 'text-sm leading-snug break-words';
  const weightClass = large ? 'font-mono text-base leading-snug break-words' : 'font-mono text-xs leading-snug break-words';

  return (
    <div className={`grid grid-cols-2 ${large ? 'gap-4 p-3 bg-black/80 mb-2' : 'gap-3 mt-2 p-2.5 bg-black/50'} rounded border border-gray-800`}>
      <div className="border-r border-gray-800 pr-3 min-w-0 flex flex-col gap-0.5">
        <span className={`${labelClass} text-hyrox-yellow`}>Rx</span>
        <span className={`font-bold text-white ${repsClass}`}>{rxReps}</span>
        {rxWeight && <span className={`text-gray-300 ${weightClass}`}>{rxWeight}</span>}
      </div>
      <div className="pl-1 min-w-0 flex flex-col gap-0.5">
        <span className={`${labelClass} text-gray-400`}>Scaled</span>
        {bothScaledEmpty ? (
          <span className={`font-semibold text-gray-400 italic ${repsClass}`}>wie Rx</span>
        ) : (
          <>
            <span className={`font-semibold text-gray-300 ${repsClass}`}>{effectiveScaledReps}</span>
            {effectiveScaledWeight && <span className={`text-gray-400 ${weightClass}`}>{effectiveScaledWeight}</span>}
          </>
        )}
      </div>
    </div>
  );
};

const StationsSchedule = ({ stations, large = false }: { stations: StationInfo[]; large?: boolean }) => (
  <>
    {/* Mobile (< 768px): Gestapelte Karten pro Station */}
    <div className="md:hidden space-y-2.5">
      {stations.map((st, sIdx) => (
        <div
          key={sIdx}
          className={`bg-gray-900/80 border border-gray-800 rounded-lg p-3 space-y-1.5 ${large ? 'text-sm' : 'text-xs'}`}
        >
          <div>
            <span className="text-gray-500 uppercase font-semibold text-[10px] tracking-wider block">Station</span>
            <span className={`font-bold text-white ${large ? 'text-base' : 'text-sm'} break-words`}>{st.name}</span>
          </div>
          <div>
            <span className="text-gray-500 uppercase font-semibold text-[10px] tracking-wider block">Equipment</span>
            <span className="text-gray-300 font-mono break-words">{st.equipment}</span>
          </div>
          <div>
            <span className="text-gray-500 uppercase font-semibold text-[10px] tracking-wider block">Athleten</span>
            <span className="font-bold text-hyrox-yellow">{st.athletes} Pers.</span>
          </div>
          <div>
            <span className="text-gray-500 uppercase font-semibold text-[10px] tracking-wider block">Rotation / Wechsel</span>
            <span className="text-gray-300 italic break-words">{st.rotation}</span>
          </div>
        </div>
      ))}
    </div>

    {/* Ab 768px (md+): Kompakte Tabelle */}
    <div className="hidden md:block overflow-x-auto">
      <table className={`w-full text-left ${large ? 'text-sm' : 'text-xs'} border-collapse`}>
        <thead>
          <tr className={`border-b border-gray-800 text-gray-400 uppercase tracking-wider ${large ? 'text-xs font-bold' : 'font-semibold'}`}>
            <th className={`${large ? 'py-2.5' : 'py-2'} pr-4`}>Station</th>
            <th className={`${large ? 'py-2.5' : 'py-2'} pr-4`}>Equipment</th>
            <th className={`${large ? 'py-2.5' : 'py-2'} pr-4 text-center`}>Athleten</th>
            <th className={large ? 'py-2.5' : 'py-2'}>Rotation / Wechsel</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-800/60 font-sans">
          {stations.map((st, sIdx) => (
            <tr key={sIdx} className={`text-gray-200 ${large ? 'text-base' : ''}`}>
              <td className={`${large ? 'py-3' : 'py-2.5'} pr-4 font-bold text-white whitespace-nowrap`}>{st.name}</td>
              <td className={`${large ? 'py-3 text-sm' : 'py-2.5 text-xs'} pr-4 text-gray-300 font-mono`}>{st.equipment}</td>
              <td className={`${large ? 'py-3' : 'py-2.5'} pr-4 text-center font-bold text-hyrox-yellow whitespace-nowrap`}>{st.athletes} Pers.</td>
              <td className={`${large ? 'py-3 text-sm' : 'py-2.5'} text-gray-300 italic`}>{st.rotation}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  </>
);

const CoachSectionCard = ({ 
  section, 
  type, 
  icon, 
  onReorder,
  sectionKey,
  onSwap,
  swapping
}: { 
  section: WorkoutSection, 
  type: string, 
  icon: React.ReactNode, 
  onReorder?: (from: number, to: number) => void,
  sectionKey?: string,
  onSwap?: (index: number) => void,
  swapping?: string | null
}) => {
  const borderColor = type === 'workout' ? 'border-hyrox-yellow' : 'border-hyrox-gray';
  
  const handleDragStart = (e: React.DragEvent, index: number) => {
    e.dataTransfer.setData("text/plain", index.toString());
    e.dataTransfer.effectAllowed = "move";
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
  };

  const handleDrop = (e: React.DragEvent, targetIndex: number) => {
    e.preventDefault();
    const sourceIndex = parseInt(e.dataTransfer.getData("text/plain"));
    if (sourceIndex !== targetIndex && onReorder) {
      onReorder(sourceIndex, targetIndex);
    }
  };

  return (
    <div className={`mb-6 p-6 border-l-4 ${borderColor} bg-gray-900/50 rounded-r-lg`}>
      <div className="flex items-center justify-between mb-3">
        <h3 className={`${(section.title || '').trim().length > 28 ? 'text-lg' : 'text-xl'} font-display font-bold uppercase text-white flex flex-wrap items-center gap-2 break-words min-w-0`}>
           <span className="text-hyrox-yellow flex-shrink-0">{icon}</span> <span className="break-words min-w-0">{section.title}</span> <span className="text-gray-500 text-sm font-sans normal-case whitespace-nowrap">({section.duration})</span>
        </h3>
      </div>
      
      {/* Strategien: Coach Strategy & Athlete Strategy */}
      {(section.coachStrategy || section.athleteStrategy) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mb-4">
          {section.coachStrategy && (
            <div className="p-3.5 bg-blue-950/40 border-l-2 border-blue-500 rounded-r text-sm text-blue-200">
              <strong className="block text-blue-400 uppercase text-xs font-bold mb-1">Coach Strategy</strong>
              <p className="leading-relaxed">{section.coachStrategy}</p>
            </div>
          )}
          {section.athleteStrategy && (
            <div className="p-3.5 bg-yellow-950/20 border-l-2 border-hyrox-yellow rounded-r text-sm text-yellow-100/90">
              <strong className="block text-hyrox-yellow uppercase text-xs font-bold mb-1">Athleten-Strategie</strong>
              <p className="leading-relaxed">{section.athleteStrategy}</p>
            </div>
          )}
        </div>
      )}

      {/* Stationsplan & Zirkel-Einteilung (falls vorhanden) */}
      {section.stations && section.stations.length > 0 && (
        <div className="mb-4 bg-black/50 rounded-lg border border-gray-800 p-3.5">
          <div className="text-xs font-bold uppercase tracking-wider text-hyrox-yellow mb-2.5 flex items-center gap-1.5">
            <ActivityIcon className="w-4 h-4" /> Stationsplan & Zirkel-Einteilung
          </div>
          <StationsSchedule stations={section.stations} />
        </div>
      )}

      {/* Übungsliste mit Rx und Scaled Spalten */}
      <ul className="space-y-3">
        {section.exercises.map((ex, idx) => {
          const isSwapping = swapping === `${sectionKey}-${idx}`;
          return (
          <li 
            key={idx} 
            className="border-b border-gray-800/80 pb-3 last:border-0 group hover:bg-gray-800/20 p-2.5 rounded transition-colors flex items-start gap-2.5"
            draggable={!!onReorder}
            onDragStart={(e) => handleDragStart(e, idx)}
            onDragOver={handleDragOver}
            onDrop={(e) => handleDrop(e, idx)}
          >
            {onReorder && (
               <div className="mt-1 cursor-move text-gray-600 hover:text-gray-400">
                 <GripVerticalIcon className="w-4 h-4" />
               </div>
            )}
            
            <div className="flex-grow">
                <div className="flex justify-between items-center font-semibold text-gray-200">
                  <span className="text-base font-bold text-white">
                    {isSwapping ? <span className="animate-pulse text-hyrox-yellow">Tausche Übung...</span> : ex.name}
                  </span>
                  {onSwap && !isSwapping && (
                    <button 
                      onClick={() => onSwap(idx)}
                      title="Übung tauschen"
                      aria-label="Übung tauschen"
                      className="text-gray-500 hover:text-hyrox-yellow transition-colors focus-visible:ring-2 focus-visible:ring-hyrox-yellow focus-visible:outline-none rounded p-1"
                    >
                      <RefreshCwIcon className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {/* 2 Spalten: Rx und Scaled (Reps & Gewicht je Spalte untereinander) */}
                <RxScaledColumns ex={ex} />

                {/* Details unter der Übung: Technik, Coach, Ablauf */}
                {(ex.techniqueCue || ex.coachNotes || ex.notes) && (
                  <div className="mt-2.5 space-y-1.5 pt-2 border-t border-gray-800/80 text-sm">
                    {ex.techniqueCue && (
                      <div className="text-gray-300 leading-snug">
                        <span className="text-hyrox-yellow font-bold uppercase text-xs mr-1.5">Technik:</span>
                        {ex.techniqueCue}
                      </div>
                    )}
                    {ex.coachNotes && (
                      <div className="text-blue-200 leading-snug">
                        <span className="text-blue-400 font-bold uppercase text-xs mr-1.5">Coach:</span>
                        {ex.coachNotes}
                      </div>
                    )}
                    {ex.notes && (
                      <div className="text-gray-400 leading-snug">
                        <span className="text-gray-300 font-bold uppercase text-xs mr-1.5">Ablauf:</span>
                        {ex.notes}
                      </div>
                    )}
                  </div>
                )}
            </div>
          </li>
          );
        })}
      </ul>
    </div>
  );
};

// -- ATHLETE CARD (POSTER STYLE) --
const getWeightToDisplay = (weight?: string, weightScaled?: string, isRx?: boolean) => {
    const w = !isRx && weightScaled ? weightScaled : weight;
    if (!w) return null;
    const lower = w.toLowerCase().trim();
    if (lower === 'bw' || lower === 'bodyweight' || lower === 'körpergewicht' || lower === '-') return null;
    return w;
};

type PosterDensity = 'comfortable' | 'compact' | 'dense' | 'ultraDense';
const POSTER_DENSITY_ORDER: PosterDensity[] = ['comfortable', 'compact', 'dense', 'ultraDense'];

const estimateInitialDensity = (plan: WorkoutPlan, isEditing?: boolean): PosterDensity => {
  const totalExercises =
    plan.workout1.exercises.length +
    (plan.workout2?.exercises.length || 0) +
    (isEditing ? plan.warmup.exercises.length : 0);
  if (totalExercises > 13) return 'ultraDense';
  if (totalExercises > 9) return 'dense';
  if (totalExercises > 6) return 'compact';
  return 'comfortable';
};

const AthletePoster = React.forwardRef<HTMLDivElement, { 
  plan: WorkoutPlan, 
  onSwap: (section: 'workout1' | 'workout2', index: number) => void,
  swapping: string | null 
  prefs: UserPreferences,
  onRepUpdate?: (section: 'workout1' | 'workout2', index: number, newReps: string) => void,
  isEditing?: boolean,
  onSectionUpdate?: (key: keyof WorkoutPlan, newSection: WorkoutSection) => void,
  onQuoteUpdate?: (q: string) => void,
  onWeatherUpdate?: (field: 'location' | 'temperature', val: string) => void,
  onToggleFinisher?: (enable: boolean) => void,
  isRx?: boolean,
  setIsRx?: (rx: boolean) => void,
  onRegisterWaitForFit?: (fn: () => Promise<void>) => void
}>(({ plan, onSwap, swapping, prefs, onRepUpdate, isEditing, onSectionUpdate, onQuoteUpdate, onWeatherUpdate, onToggleFinisher, isRx = true, setIsRx, onRegisterWaitForFit }, ref) => {
  const dateObj = plan.scheduledDate ? new Date(plan.scheduledDate) : new Date();
  const dateString = dateObj.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' });
  const timeString = plan.scheduledTime ? ` • ${plan.scheduledTime} Uhr` : '';
  
  // Resolve Background Image based on Winter Style or Coach
  const WINTER_BG_URL = "https://static.wixstatic.com/media/1476f9_464e63ea0a4f400d9034f524887e88e2~mv2.png";
  const rawBgUrl = prefs.winterStyle 
    ? WINTER_BG_URL 
    : (COACH_IMAGES[plan.coach] || COACH_IMAGES.Thomas);
    
  const bgImageSrc = useBase64Image(rawBgUrl);
  
  // Resolve Logos
  const cultLogoSrc = useBase64Image("https://static.wixstatic.com/media/1476f9_682b87b4b99f45cea3ec4e0a11f92311~mv2.png");
  const hyroxLogoSrc = useBase64Image("https://static.wixstatic.com/media/1476f9_4f0c53c5b72d40568660e46ca09e79f1~mv2.png");
  const qrCodeSrc = useBase64Image("https://static.wixstatic.com/media/1476f9_e4676eaa1f0b40c099afae4efa06817d~mv2.png");

  const getImgProps = (src: string) => src.startsWith('data:') ? {} : { crossOrigin: "anonymous" as const };

  const isIndoor = prefs.locationType === 'Indoor';
  const showWeather = !isIndoor && plan.weather && plan.weather.location && plan.weather.temperature;
  const cityOnly = plan.weather.location.replace(/^\d+\s*/, '').trim();

  // -- AUTO-FIT BY MEASUREMENT (WITH INITIAL ESTIMATION) --
  const [density, setDensity] = useState<PosterDensity>(() => estimateInitialDensity(plan, isEditing));
  const [scale, setScale] = useState<number>(1);
  const [measureNonce, setMeasureNonce] = useState<number>(0);

  const viewportRef = useRef<HTMLDivElement>(null);
  const fitContentRef = useRef<HTMLDivElement>(null);
  const passCountRef = useRef<number>(0);
  const fitSettledRef = useRef<boolean>(false);
  const fitResolversRef = useRef<Array<() => void>>([]);
  const lastViewportSizeRef = useRef<{ w: number; h: number }>({ w: 0, h: 0 });
  const lastDepsRef = useRef<{
    plan: WorkoutPlan;
    isRx: boolean;
    isEditing: boolean;
    locationType: string;
    level: string;
    nonce: number;
  } | null>(null);

  const markFitSettled = useCallback(() => {
    fitSettledRef.current = true;
    if (fitResolversRef.current.length > 0) {
      const pending = fitResolversRef.current.splice(0, fitResolversRef.current.length);
      pending.forEach((resolve) => resolve());
    }
  }, []);

  const waitForFit = useCallback(async () => {
    if (typeof document !== 'undefined' && document.fonts && document.fonts.ready) {
      try {
        await document.fonts.ready;
      } catch {
        // ignore font loading errors
      }
    }
    if (!fitSettledRef.current) {
      await new Promise<void>((resolve) => {
        const timeoutId = setTimeout(resolve, 800);
        fitResolversRef.current.push(() => {
          clearTimeout(timeoutId);
          resolve();
        });
      });
    }
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
    );
  }, []);

  useEffect(() => {
    if (onRegisterWaitForFit) {
      onRegisterWaitForFit(waitForFit);
    }
  }, [onRegisterWaitForFit, waitForFit]);

  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const w = Math.round(entry.contentRect.width);
      const h = Math.round(entry.contentRect.height);
      if (w <= 0 || h <= 0) return;
      const prev = lastViewportSizeRef.current;
      if (Math.abs(w - prev.w) > 1 || Math.abs(h - prev.h) > 1) {
        lastViewportSizeRef.current = { w, h };
        setMeasureNonce((n) => n + 1);
      }
    });
    observer.observe(vp);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    let active = true;
    if (typeof document !== 'undefined' && document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => {
        if (active) setMeasureNonce((n) => n + 1);
      });
    }
    return () => {
      active = false;
    };
  }, []);

  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    const content = fitContentRef.current;

    const prevDeps = lastDepsRef.current;
    const depsChanged =
      !prevDeps ||
      prevDeps.plan !== plan ||
      prevDeps.isRx !== isRx ||
      prevDeps.isEditing !== !!isEditing ||
      prevDeps.locationType !== prefs.locationType ||
      prevDeps.level !== prefs.level ||
      prevDeps.nonce !== measureNonce;

    if (depsChanged) {
      lastDepsRef.current = {
        plan,
        isRx,
        isEditing: !!isEditing,
        locationType: prefs.locationType,
        level: prefs.level,
        nonce: measureNonce,
      };
      passCountRef.current = 0;
      fitSettledRef.current = false;

      const initialDensity = estimateInitialDensity(plan, isEditing);
      if (density !== initialDensity || scale !== 1) {
        if (content) {
          content.style.transformOrigin = 'top center';
          content.style.transform = '';
        }
        setDensity(initialDensity);
        setScale(1);
        return;
      }
    }

    if (!viewport || !content || viewport.clientHeight <= 0) {
      markFitSettled();
      return;
    }

    content.style.transformOrigin = 'top center';
    content.style.transform = scale < 1 ? `scale(${scale})` : '';

    const availableH = viewport.clientHeight;
    const neededH = content.scrollHeight;

    // Max. 6 Durchläufe pro Inhalts-/Größenänderung zur Vermeidung von Endlosschleifen
    if (passCountRef.current < 6) {
      if (scale === 1 && neededH > availableH) {
        const currentIdx = POSTER_DENSITY_ORDER.indexOf(density);
        if (currentIdx < POSTER_DENSITY_ORDER.length - 1) {
          passCountRef.current += 1;
          setDensity(POSTER_DENSITY_ORDER[currentIdx + 1]);
          return;
        }
        const rawScale = (availableH - 2) / neededH;
        const nextScale = Math.max(0.6, Math.min(1, Math.floor(rawScale * 1000) / 1000));
        if (nextScale < 1 - 0.002) {
          passCountRef.current += 1;
          setScale(nextScale);
          return;
        }
      } else if (scale < 1 && neededH * scale > availableH && scale > 0.6) {
        const rawScale = (availableH - 2) / neededH;
        const nextScale = Math.max(0.6, Math.min(1, Math.floor(rawScale * 1000) / 1000));
        if (nextScale < scale - 0.002) {
          passCountRef.current += 1;
          setScale(nextScale);
          return;
        }
      }
    }

    markFitSettled();
  }, [plan, isRx, isEditing, prefs.locationType, prefs.level, measureNonce, density, scale, markFitSettled]);

  const styles = {
    comfortable: {
      mainHeaderSize: "text-3xl",
      mainHeaderLongSize: "text-2xl",
      subHeaderSize: "text-xl",
      subHeaderLongSize: "text-lg",
      repFontSize: "text-lg",
      nameFontSize: "text-lg",
      weightFontSize: "text-base",
      listSpacing: "space-y-1.5",
      sectionGap: "gap-4",
      topHeaderMargin: "mb-4",
      timelineMargin: "mt-3",
      lineHeight: "leading-tight"
    },
    compact: {
      mainHeaderSize: "text-xl",
      mainHeaderLongSize: "text-lg",
      subHeaderSize: "text-lg",
      subHeaderLongSize: "text-base",
      repFontSize: "text-base",
      nameFontSize: "text-base",
      weightFontSize: "text-sm",
      listSpacing: "space-y-1",
      sectionGap: "gap-2.5",
      topHeaderMargin: "mb-2.5",
      timelineMargin: "mt-2",
      lineHeight: "leading-tight"
    },
    dense: {
      mainHeaderSize: "text-lg",
      mainHeaderLongSize: "text-base",
      subHeaderSize: "text-base",
      subHeaderLongSize: "text-sm",
      repFontSize: "text-sm",
      nameFontSize: "text-sm",
      weightFontSize: "text-xs",
      listSpacing: "space-y-0.5",
      sectionGap: "gap-1.5",
      topHeaderMargin: "mb-1.5",
      timelineMargin: "mt-1.5",
      lineHeight: "leading-tight"
    },
    ultraDense: {
      mainHeaderSize: "text-base",
      mainHeaderLongSize: "text-sm",
      subHeaderSize: "text-sm",
      subHeaderLongSize: "text-xs",
      repFontSize: "text-xs",
      nameFontSize: "text-xs",
      weightFontSize: "text-[10px]",
      listSpacing: "space-y-0",
      sectionGap: "gap-1",
      topHeaderMargin: "mb-1",
      timelineMargin: "mt-1",
      lineHeight: "leading-snug"
    }
  }[density];

  const getYellowHeaderClass = (title?: string) => {
    const isLong = (title || '').trim().length > 28;
    const sizeClass = isLong ? styles.mainHeaderLongSize : styles.mainHeaderSize;
    return `text-hyrox-yellow ${sizeClass} font-bold font-display uppercase tracking-wider mb-0 flex flex-wrap items-baseline gap-x-2 gap-y-0.5 break-words min-w-0 leading-tight`;
  };
  const whiteHeaderStyle = `text-white ${styles.subHeaderSize} font-bold font-display uppercase tracking-wider mb-0 flex flex-wrap items-baseline gap-x-2 break-words min-w-0 leading-tight`;
  const strategyClampClass = density === 'dense' || density === 'ultraDense' ? 'line-clamp-3' : 'line-clamp-4';
  const quoteSizeClass = density === 'dense' || density === 'ultraDense' ? 'text-xs' : 'text-sm';
  const listGridStyle = "grid grid-cols-[45px_1fr] gap-x-2 items-baseline";
  const repsStyle = `text-right font-normal text-white font-sans ${styles.repFontSize}`;
  const nameStyle = `text-left font-medium text-white/90 ${styles.nameFontSize} ${styles.lineHeight} w-full min-w-0`;

  // -- Editing Handlers --
  const updateExercise = (sectionKey: keyof WorkoutPlan, index: number, field: keyof Exercise, val: string) => {
    if (!onSectionUpdate) return;
    const section = plan[sectionKey] as WorkoutSection;
    const updatedExercises = [...section.exercises];
    updatedExercises[index] = { ...updatedExercises[index], [field]: val };
    onSectionUpdate(sectionKey, { ...section, exercises: updatedExercises });
  };
  
  const addExercise = (sectionKey: keyof WorkoutPlan) => {
     if (!onSectionUpdate) return;
     const section = plan[sectionKey] as WorkoutSection;
     const newEx: Exercise = { name: "New Exercise", reps: "10x", weight: "" };
     onSectionUpdate(sectionKey, { ...section, exercises: [...section.exercises, newEx] });
  };

  const removeExercise = (sectionKey: keyof WorkoutPlan, index: number) => {
     if (!onSectionUpdate) return;
     const section = plan[sectionKey] as WorkoutSection;
     const updatedExercises = [...section.exercises];
     updatedExercises.splice(index, 1);
     onSectionUpdate(sectionKey, { ...section, exercises: updatedExercises });
  };
  
  const updateSectionTitle = (sectionKey: keyof WorkoutPlan, val: string) => {
      if (!onSectionUpdate) return;
      const section = plan[sectionKey] as WorkoutSection;
      onSectionUpdate(sectionKey, { ...section, title: val });
  };

  const updateSectionDuration = (sectionKey: keyof WorkoutPlan, val: string) => {
      if (!onSectionUpdate) return;
      const section = plan[sectionKey] as WorkoutSection;
      onSectionUpdate(sectionKey, { ...section, duration: val });
  };

  const updateSectionAthleteStrategy = (sectionKey: keyof WorkoutPlan, val: string) => {
      if (!onSectionUpdate) return;
      const section = plan[sectionKey] as WorkoutSection;
      onSectionUpdate(sectionKey, { ...section, athleteStrategy: val });
  };

  const [activeTooltip, setActiveTooltip] = useState<string | null>(null);

  return (
    <div 
      ref={ref} 
      onClick={() => setActiveTooltip(null)}
      className="relative w-full max-w-md mx-auto aspect-[9/16] bg-black text-white overflow-hidden shadow-2xl rounded-sm flex flex-col font-sans group/card cursor-default"
    >
      {/* Background Image & Overlay */}
      <img 
        src={bgImageSrc} 
        alt="Coach Background"
        {...getImgProps(bgImageSrc)}
        className="absolute inset-0 w-full h-full object-cover grayscale opacity-60 pointer-events-none"
      />
      <div className="absolute inset-0 bg-gradient-to-b from-black/90 via-black/40 to-black/90 pointer-events-none"></div>

      {/* Content Container */}
      <div className="relative z-10 flex flex-col h-full text-left">
        {/* Measurable Auto-Fit Area (Header + Timeline + Quote) */}
        <div ref={viewportRef} className="flex-1 min-h-0 overflow-hidden px-6 pt-5 pb-2">
          <div ref={fitContentRef} className="w-full min-h-full flex flex-col">
        
        {/* Header Section (Logos + Info) */}
        <div className={`${styles.topHeaderMargin} flex flex-col items-center justify-center w-full relative flex-shrink-0`}>
            <div className="flex flex-row items-center justify-center gap-8 mb-2 w-full">
              {/* Logo 1: Cult Fitness - INCREASED SIZE TO 35px */}
              <img 
                src={cultLogoSrc} 
                alt="Cult Fitness" 
                className="h-[35px] w-auto object-contain flex-shrink-0"
                {...getImgProps(cultLogoSrc)}
              />
              
              {/* Logo 2: HYROX / Branding - ADDED flex-shrink-0 to prevent Safari squash */}
              <img 
                src={hyroxLogoSrc} 
                alt="HYROX" 
                className="h-[40px] w-auto object-contain flex-shrink-0"
                {...getImgProps(hyroxLogoSrc)}
              />
            </div>

            {/* Info Line: Logic for Indoor vs Outdoor */}
            <div className="flex items-center justify-center gap-2 text-sm font-medium text-gray-200 tracking-wide bg-black/30 px-3 py-1 rounded-full backdrop-blur-sm border border-white/5 whitespace-nowrap">
              {isIndoor && !isEditing ? (
                 <span className="uppercase tracking-widest font-bold text-hyrox-yellow">{prefs.level}</span>
              ) : (
                <>
                  <span>{dateString}{timeString}</span>
                  {/* EDITABLE LOCATION/WEATHER SECTION */}
                  {isEditing ? (
                      <div className="flex items-center gap-1 mx-2">
                        <span className="text-hyrox-yellow">•</span>
                        <input 
                           value={plan.weather.location}
                           onChange={(e) => onWeatherUpdate && onWeatherUpdate('location', e.target.value)}
                           className="bg-transparent border-b border-gray-600 w-24 text-center focus:border-white outline-none text-white"
                        />
                        <span className="text-hyrox-yellow">•</span>
                        <input 
                           value={plan.weather.temperature}
                           onChange={(e) => onWeatherUpdate && onWeatherUpdate('temperature', e.target.value)}
                           className="bg-transparent border-b border-gray-600 w-12 text-center focus:border-white outline-none text-white"
                        />
                      </div>
                  ) : (showWeather || !isIndoor) && (
                    <>
                      <span className="text-hyrox-yellow">•</span>
                      <span>{cityOnly}</span>
                      <span className="text-hyrox-yellow">•</span>
                      <CloudSunIcon className="w-4 h-4 text-hyrox-yellow" />
                      <span>{plan.weather.temperature}</span>
                    </>
                  )}
                </>
              )}
            </div>
        </div>

        {/* Minimalist Timeline - Compact top-aligned vertical spacing */}
        <div className={`relative flex flex-col justify-start px-2 ${styles.timelineMargin} ${styles.sectionGap}`}>
            
            {/* Briefing */}
            <div className={whiteHeaderStyle}>
                Briefing 
                {isEditing ? (
                    <input 
                        value={plan.briefing.duration} 
                        onChange={(e) => updateSectionDuration('briefing', e.target.value)} 
                        className="bg-transparent border-b border-gray-600 focus:border-hyrox-yellow outline-none w-12 text-base text-gray-300 ml-2"
                    />
                ) : (
                    <span className="text-white text-base font-normal normal-case italic opacity-70 ml-2">{plan.briefing.duration}</span>
                )}
            </div>

            {/* Warmup */}
            <div className="flex flex-col">
                <div className={whiteHeaderStyle}>
                    Warm-Up 
                    {isEditing ? (
                        <input 
                            value={plan.warmup.duration} 
                            onChange={(e) => updateSectionDuration('warmup', e.target.value)} 
                            className="bg-transparent border-b border-gray-600 focus:border-hyrox-yellow outline-none w-12 text-base text-gray-300 ml-2"
                        />
                    ) : (
                        <span className="text-white text-base font-normal normal-case italic opacity-70 ml-2">{plan.warmup.duration}</span>
                    )}
                </div>
                
                {/* Render Warmup Exercises - Usually hidden in compact view, but required for manual editing/details */}
                {isEditing && (
                    <ul className={`${styles.listSpacing} pl-1 ml-1 mt-1 list-none`}>
                        {plan.warmup.exercises.map((ex, i) => (
                            <li key={i} className={`group/item relative ${listGridStyle}`}>
                                {/* Reps */}
                                <div className={`${repsStyle} flex items-center justify-end gap-1 relative group/reps`}>
                                    <input 
                                        value={ex.reps}
                                        onChange={(e) => updateExercise('warmup', i, 'reps', e.target.value)}
                                        className="bg-transparent border-b border-gray-700 focus:border-white outline-none w-full text-right"
                                    />
                                </div>
                                
                                <div className={`${nameStyle} flex items-center`}>
                                    <div className="flex flex-grow gap-2">
                                        <input 
                                            value={ex.name}
                                            onChange={(e) => updateExercise('warmup', i, 'name', e.target.value)}
                                            className="bg-transparent border-b border-gray-700 focus:border-white outline-none w-full"
                                        />
                                        <input 
                                            value={ex.weight || ''}
                                            onChange={(e) => updateExercise('warmup', i, 'weight', e.target.value)}
                                            placeholder="kg"
                                            className="bg-transparent border-b border-gray-700 focus:border-white outline-none w-12 text-xs"
                                        />
                                        <button onClick={() => removeExercise('warmup', i)} aria-label="Übung entfernen" className="text-red-500 hover:text-red-400"><TrashIcon className="w-4 h-4" /></button>
                                    </div>
                                </div>
                            </li>
                        ))}
                    </ul>
                )}
                
                {isEditing && (
                    <button 
                        onClick={() => addExercise('warmup')}
                        aria-label="Warmup-Übung hinzufügen"
                        className="mt-1 flex items-center justify-center gap-1 text-xs text-gray-500 border border-dashed border-gray-700 rounded py-1 hover:text-white hover:border-gray-500 transition-colors w-1/2 ml-10"
                    >
                        <PlusIcon className="w-3 h-3" /> Add Warmup
                    </button>
                )}
            </div>

            {/* Workout 1 - This section usually grows the most */}
            <div className="flex flex-col min-w-0">
                <div className={getYellowHeaderClass(plan.workout1.title)}>
                    {isEditing ? (
                        <>
                         <input 
                           value={plan.workout1.title} 
                           onChange={(e) => updateSectionTitle('workout1', e.target.value)}
                           className="bg-transparent border-b border-gray-600 focus:border-hyrox-yellow outline-none w-2/3 uppercase font-display"
                         />
                         <input 
                           value={plan.workout1.duration} 
                           onChange={(e) => updateSectionDuration('workout1', e.target.value)}
                           className="bg-transparent border-b border-gray-600 focus:border-hyrox-yellow outline-none w-12 text-base text-gray-300"
                         />
                        </>
                    ) : (
                        <>
                          <span className="break-words min-w-0">{plan.workout1.title}</span>
                          <span className="text-white text-base font-normal normal-case italic opacity-70 whitespace-nowrap">{plan.workout1.duration}</span>
                        </>
                    )}
                </div>
                
                {(plan.workout1.athleteStrategy || isEditing) && (
                    <div className="text-xs text-hyrox-yellow/90 italic mb-1 mt-1 px-2 border-l-2 border-hyrox-yellow/50">
                        {isEditing ? (
                            <textarea 
                                value={plan.workout1.athleteStrategy || ''}
                                onChange={(e) => updateSectionAthleteStrategy('workout1', e.target.value)}
                                placeholder="Athlete Strategy (z.B. Pacing, Aufteilung)"
                                className="bg-transparent border-b border-gray-600 focus:border-hyrox-yellow outline-none w-full resize-none"
                                rows={2}
                            />
                        ) : (
                            <p className={`${strategyClampClass} break-words`}>{plan.workout1.athleteStrategy}</p>
                        )}
                    </div>
                )}

                {/* Grid list */}
                <ul className={`${styles.listSpacing} pl-1 ml-1 mt-1 list-none`}>
                    {plan.workout1.exercises.map((ex, i) => {
                        const isSwapping = swapping === `workout1-${i}`;
                        return (
                          <li key={i} className={`group/item relative ${listGridStyle}`}>
                             {/* Reps */}
                             <div className={`${repsStyle} flex items-center justify-end gap-1 relative group/reps`}>
                                 {isEditing ? (
                                     <input 
                                       value={ex.reps}
                                       onChange={(e) => updateExercise('workout1', i, 'reps', e.target.value)}
                                       className="bg-transparent border-b border-gray-700 focus:border-white outline-none w-full text-right"
                                     />
                                 ) : (
                                     onRepUpdate ? (
                                        <>
                                            <div className="flex flex-col opacity-0 group-hover/reps:opacity-100 [@media(hover:none)]:opacity-100 transition-opacity absolute right-full mr-1 z-20 bg-black/90 rounded border border-gray-700 hide-on-export">
                                                <button onClick={(e) => { e.stopPropagation(); onRepUpdate('workout1', i, adjustRepsString(ex.reps, true)); }} aria-label="Wiederholungen erhöhen" className="w-9 h-9 min-w-[36px] min-h-[36px] flex items-center justify-center hover:text-hyrox-yellow text-gray-400 focus-visible:ring-1 focus-visible:ring-hyrox-yellow focus-visible:outline-none"><ChevronUpIcon className="w-3.5 h-3.5" /></button>
                                                <button onClick={(e) => { e.stopPropagation(); onRepUpdate('workout1', i, adjustRepsString(ex.reps, false)); }} aria-label="Wiederholungen verringern" className="w-9 h-9 min-w-[36px] min-h-[36px] flex items-center justify-center hover:text-hyrox-yellow text-gray-400 focus-visible:ring-1 focus-visible:ring-hyrox-yellow focus-visible:outline-none"><ChevronDownIcon className="w-3.5 h-3.5" /></button>
                                            </div>
                                            <span>{!isRx && ex.repsScaled ? ex.repsScaled : ex.reps}</span>
                                        </>
                                     ) : <span>{!isRx && ex.repsScaled ? ex.repsScaled : ex.reps}</span>
                                 )}
                             </div>
                             
                             <div className={`${nameStyle} flex items-center justify-between`}>
                                {isEditing ? (
                                    <div className="flex flex-grow gap-2">
                                        <input 
                                           value={ex.name}
                                           onChange={(e) => updateExercise('workout1', i, 'name', e.target.value)}
                                           className="bg-transparent border-b border-gray-700 focus:border-white outline-none w-full"
                                        />
                                        <input 
                                           value={ex.weight || ''}
                                           onChange={(e) => updateExercise('workout1', i, 'weight', e.target.value)}
                                           placeholder="kg"
                                           className="bg-transparent border-b border-gray-700 focus:border-white outline-none w-12 text-xs"
                                        />
                                        <button onClick={() => removeExercise('workout1', i)} aria-label="Übung entfernen" className="text-red-500 hover:text-red-400 focus-visible:ring-2 focus-visible:ring-hyrox-yellow focus-visible:outline-none rounded"><TrashIcon className="w-4 h-4" /></button>
                                    </div>
                                ) : (
                                    isSwapping ? <span className="animate-pulse">Tausche...</span> : (
                                      <>
                                        <div className="flex items-center gap-1 group/info relative min-w-0">
                                          <span className="break-words min-w-0">{ex.name}</span>
                                          {ex.techniqueCue && (
                                              <div className="relative flex items-center hide-on-export">
                                                  <button
                                                      type="button"
                                                      onClick={(e) => {
                                                          e.stopPropagation();
                                                          setActiveTooltip(activeTooltip === `w1-${i}` ? null : `w1-${i}`);
                                                      }}
                                                      aria-label="Technik-Tipp anzeigen"
                                                      className="w-9 h-9 min-w-[36px] min-h-[36px] flex items-center justify-center text-gray-500 hover:text-hyrox-yellow cursor-pointer -ml-2"
                                                  >
                                                      <InfoIcon className="w-3.5 h-3.5" />
                                                  </button>
                                                  <div className={`absolute left-1/2 -translate-x-1/2 bottom-full mb-2 w-52 p-2.5 bg-gray-900 border border-gray-700 text-xs text-gray-200 rounded shadow-xl transition-opacity z-50 ${
                                                      activeTooltip === `w1-${i}` ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none group-hover/info:opacity-100'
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
                                                onClick={(e) => { e.stopPropagation(); onSwap('workout1', i); }}
                                                className="hide-on-export text-gray-400 hover:text-hyrox-yellow opacity-0 group-hover/item:opacity-100 [@media(hover:none)]:opacity-100 transition-opacity min-w-[36px] min-h-[36px] w-9 h-9 flex items-center justify-center focus-visible:ring-2 focus-visible:ring-hyrox-yellow focus-visible:outline-none rounded"
                                                title="Übung tauschen"
                                                aria-label="Übung tauschen"
                                              >
                                                <RefreshCwIcon className="w-3.5 h-3.5" />
                                              </button>
                                            )}
                                        </div>
                                      </>
                                    )
                                )}
                             </div>
                          </li>
                        );
                    })}
                </ul>
                {isEditing && (
                    <button 
                        onClick={() => addExercise('workout1')}
                        aria-label="Übung zu Workout 1 hinzufügen"
                        className="mt-2 flex items-center justify-center gap-1 text-xs text-gray-500 border border-dashed border-gray-700 rounded py-1 hover:text-white hover:border-gray-500 transition-colors focus-visible:ring-2 focus-visible:ring-hyrox-yellow focus-visible:outline-none"
                    >
                        <PlusIcon className="w-3 h-3" /> Add Exercise
                    </button>
                )}
            </div>

            {/* Workout 2 (Optional) */}
            {plan.workout2 && (
                <div className="flex flex-col min-w-0">
                     <div className={getYellowHeaderClass(plan.workout2.title)}>
                        {isEditing ? (
                            <div className="flex items-center w-full gap-2">
                                <input 
                                    value={plan.workout2.title || "Workout 2"} 
                                    onChange={(e) => updateSectionTitle('workout2', e.target.value)}
                                    className="bg-transparent border-b border-gray-600 focus:border-hyrox-yellow outline-none w-2/3 uppercase font-display"
                                />
                                <input 
                                    value={plan.workout2.duration || "10`"} 
                                    onChange={(e) => updateSectionDuration('workout2', e.target.value)}
                                    className="bg-transparent border-b border-gray-600 focus:border-hyrox-yellow outline-none w-12 text-base text-gray-300"
                                />
                                <button 
                                    onClick={() => onToggleFinisher && onToggleFinisher(false)}
                                    className="ml-auto text-red-500 hover:text-red-400 p-1"
                                    title="Entfernen"
                                >
                                    <TrashIcon className="w-5 h-5" />
                                </button>
                            </div>
                        ) : (
                            <>
                              <span className="break-words min-w-0">{plan.workout2.title}</span>
                              <span className="text-white text-base font-normal normal-case italic opacity-70 whitespace-nowrap">{plan.workout2.duration}</span>
                            </>
                        )}
                    </div>
                    
                    {(plan.workout2.athleteStrategy || isEditing) && (
                        <div className="text-xs text-hyrox-yellow/90 italic mb-1 mt-1 px-2 border-l-2 border-hyrox-yellow/50">
                            {isEditing ? (
                                <textarea 
                                    value={plan.workout2.athleteStrategy || ''}
                                    onChange={(e) => updateSectionAthleteStrategy('workout2', e.target.value)}
                                    placeholder="Athlete Strategy (z.B. Pacing, Aufteilung)"
                                    className="bg-transparent border-b border-gray-600 focus:border-hyrox-yellow outline-none w-full resize-none"
                                    rows={2}
                                />
                            ) : (
                                <p className={`${strategyClampClass} break-words`}>{plan.workout2.athleteStrategy}</p>
                            )}
                        </div>
                    )}

                    {/* Grid list */}
                    <ul className={`${styles.listSpacing} pl-1 ml-1 mt-1 list-none`}>
                        {plan.workout2.exercises.map((ex, i) => {
                           const isSwapping = swapping === `workout2-${i}`;
                           return (
                            <li key={i} className={`group/item relative ${listGridStyle}`}>
                                <div className={`${repsStyle} flex items-center justify-end gap-1 relative group/reps`}>
                                     {isEditing ? (
                                         <input 
                                           value={ex.reps}
                                           onChange={(e) => updateExercise('workout2', i, 'reps', e.target.value)}
                                           className="bg-transparent border-b border-gray-700 focus:border-white outline-none w-full text-right"
                                         />
                                     ) : (
                                         onRepUpdate ? (
                                            <>
                                                <div className="flex flex-col opacity-0 group-hover/reps:opacity-100 [@media(hover:none)]:opacity-100 transition-opacity absolute right-full mr-1 z-20 bg-black/90 rounded border border-gray-700 hide-on-export">
                                                    <button onClick={(e) => { e.stopPropagation(); onRepUpdate('workout2', i, adjustRepsString(ex.reps, true)); }} aria-label="Wiederholungen erhöhen" className="w-9 h-9 min-w-[36px] min-h-[36px] flex items-center justify-center hover:text-hyrox-yellow text-gray-400 focus-visible:ring-1 focus-visible:ring-hyrox-yellow focus-visible:outline-none"><ChevronUpIcon className="w-3.5 h-3.5" /></button>
                                                    <button onClick={(e) => { e.stopPropagation(); onRepUpdate('workout2', i, adjustRepsString(ex.reps, false)); }} aria-label="Wiederholungen verringern" className="w-9 h-9 min-w-[36px] min-h-[36px] flex items-center justify-center hover:text-hyrox-yellow text-gray-400 focus-visible:ring-1 focus-visible:ring-hyrox-yellow focus-visible:outline-none"><ChevronDownIcon className="w-3.5 h-3.5" /></button>
                                                </div>
                                                <span>{!isRx && ex.repsScaled ? ex.repsScaled : ex.reps}</span>
                                            </>
                                         ) : <span>{!isRx && ex.repsScaled ? ex.repsScaled : ex.reps}</span>
                                     )}
                                </div>
                                <div className={`${nameStyle} flex items-center justify-between`}>
                                    {isEditing ? (
                                        <div className="flex flex-grow gap-2">
                                            <input 
                                               value={ex.name}
                                               onChange={(e) => updateExercise('workout2', i, 'name', e.target.value)}
                                               className="bg-transparent border-b border-gray-700 focus:border-white outline-none w-full"
                                            />
                                            <input 
                                               value={ex.weight || ''}
                                               onChange={(e) => updateExercise('workout2', i, 'weight', e.target.value)}
                                               placeholder="kg"
                                               className="bg-transparent border-b border-gray-700 focus:border-white outline-none w-12 text-xs"
                                            />
                                            <button onClick={() => removeExercise('workout2', i)} aria-label="Übung entfernen" className="text-red-500 hover:text-red-400 focus-visible:ring-2 focus-visible:ring-hyrox-yellow focus-visible:outline-none rounded"><TrashIcon className="w-4 h-4" /></button>
                                        </div>
                                    ) : (
                                        isSwapping ? <span className="animate-pulse">Tausche...</span> : (
                                          <>
                                            <div className="flex items-center gap-1 group/info relative min-w-0">
                                              <span className="break-words min-w-0">{ex.name}</span>
                                              {ex.techniqueCue && (
                                                  <div className="relative flex items-center hide-on-export">
                                                      <button
                                                          type="button"
                                                          onClick={(e) => {
                                                              e.stopPropagation();
                                                              setActiveTooltip(activeTooltip === `w2-${i}` ? null : `w2-${i}`);
                                                          }}
                                                          aria-label="Technik-Tipp anzeigen"
                                                          className="w-9 h-9 min-w-[36px] min-h-[36px] flex items-center justify-center text-gray-500 hover:text-hyrox-yellow cursor-pointer -ml-2"
                                                      >
                                                          <InfoIcon className="w-3.5 h-3.5" />
                                                      </button>
                                                      <div className={`absolute left-1/2 -translate-x-1/2 bottom-full mb-2 w-52 p-2.5 bg-gray-900 border border-gray-700 text-xs text-gray-200 rounded shadow-xl transition-opacity z-50 ${
                                                          activeTooltip === `w2-${i}` ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none group-hover/info:opacity-100'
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
                                                    onClick={(e) => { e.stopPropagation(); onSwap('workout2', i); }}
                                                    className="hide-on-export text-gray-400 hover:text-hyrox-yellow opacity-0 group-hover/item:opacity-100 [@media(hover:none)]:opacity-100 transition-opacity min-w-[36px] min-h-[36px] w-9 h-9 flex items-center justify-center focus-visible:ring-2 focus-visible:ring-hyrox-yellow focus-visible:outline-none rounded"
                                                    title="Übung tauschen"
                                                    aria-label="Übung tauschen"
                                                  >
                                                    <RefreshCwIcon className="w-3.5 h-3.5" />
                                                  </button>
                                                )}
                                            </div>
                                          </>
                                        )
                                    )}
                                </div>
                            </li>
                          );
                        })}
                    </ul>
                     {isEditing && (
                        <button 
                            onClick={() => addExercise('workout2')}
                            aria-label="Übung zu Workout 2 hinzufügen"
                            className="mt-2 flex items-center justify-center gap-1 text-xs text-gray-500 border border-dashed border-gray-700 rounded py-1 hover:text-white hover:border-gray-500 transition-colors focus-visible:ring-2 focus-visible:ring-hyrox-yellow focus-visible:outline-none"
                        >
                            <PlusIcon className="w-3 h-3" /> Add Exercise
                        </button>
                    )}
                </div>
            )}
            
            {/* ADD FINISHER BUTTON (Only if missing and editing) */}
            {!plan.workout2 && isEditing && (
                <div className="flex justify-center mt-2">
                    <button 
                        onClick={() => onToggleFinisher && onToggleFinisher(true)}
                        className="flex items-center gap-2 text-sm font-bold uppercase tracking-widest text-hyrox-yellow border border-dashed border-hyrox-yellow/50 rounded px-4 py-2 hover:bg-hyrox-yellow/10 transition-colors"
                    >
                        <PlusIcon className="w-4 h-4" /> Add Finisher / Workout 2
                    </button>
                </div>
            )}

            {/* Cooldown */}
             <div>
                <div className={whiteHeaderStyle}>
                    Cool Down 
                    {isEditing ? (
                        <input 
                            value={plan.cooldown.duration} 
                            onChange={(e) => updateSectionDuration('cooldown', e.target.value)} 
                            className="bg-transparent border-b border-gray-600 focus:border-hyrox-yellow outline-none w-12 text-base text-gray-300 ml-2"
                        />
                    ) : (
                        <span className="text-white text-base font-normal normal-case italic opacity-70 ml-2">{plan.cooldown.duration}</span>
                    )}
                </div>
            </div>

        </div>

        {/* Quote inside measured Auto-Fit area (wraps freely, stays above Ticket Footer) */}
        {(plan.quote || isEditing) && (
          <div className="mt-auto pt-2 flex items-start justify-center gap-1.5 opacity-85 w-full">
            <span className="text-base leading-snug flex-shrink-0">🏁</span>
            {isEditing ? (
              <input 
                value={plan.quote}
                onChange={(e) => onQuoteUpdate && onQuoteUpdate(e.target.value)}
                className={`${quoteSizeClass} italic font-serif text-gray-300 text-center bg-transparent border-b border-gray-700 focus:border-white outline-none w-full max-w-xs`}
              />
            ) : (
              <span className={`${quoteSizeClass} italic font-serif text-gray-300 text-center break-words whitespace-normal min-w-0 leading-snug`}>
                „{plan.quote}“
              </span>
            )}
          </div>
        )}
          </div>
        </div>

        {/* Ticket Footer - 2 Columns (Text Left, Image Right) - Black Background - Full Bleed */}
        <div className="flex-shrink-0 grid grid-cols-[1fr_auto] gap-4 items-center bg-black pt-3.5 px-6 pb-5 w-full border-t border-gray-800 rounded-b-sm">
          <div className="text-left">
            <p className="text-[10px] font-sans text-gray-400 uppercase tracking-widest leading-relaxed">
              Out of Cult Fitness Hyrox tickets?<br/>
              <span className="text-white font-bold">order new ones here:</span>
            </p>
          </div>
          <div className="flex-shrink-0">
            <img 
              src={qrCodeSrc} 
              alt="QR Code" 
              className="w-[50px] h-[50px] bg-white p-1 rounded-sm shadow-sm flex-shrink-0"
              {...getImgProps(qrCodeSrc)}
            />
          </div>
        </div>

      </div>
    </div>
  );
});


export const WorkoutDisplay: React.FC<WorkoutDisplayProps> = ({ plan, onPlanUpdate, onRegenerate, prefs }) => {
  const [viewMode, setViewMode] = useState<'athlete' | 'coach' | 'equipment'>('athlete');
  const [swapping, setSwapping] = useState<string | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [isRx, setIsRx] = useState(true);
  
  // States for overlays
  const [alertMessage, setAlertMessage] = useState<string | null>(null);
  
  const posterRef = useRef<HTMLDivElement>(null);
  const waitForPosterFitRef = useRef<(() => Promise<void>) | null>(null);

  // Helper to generate blob from a ref
  // MODIFIED: SAFARI DOUBLE-SHOT STRATEGY + EXPLICIT IMAGE DECODING + AUTO-FIT SYNC
  const getImage = async (elementRef: React.RefObject<HTMLDivElement | null>, qualityMultiplier = 2) => {
      if (!elementRef.current) return null;
      
      const filterFn = (node: HTMLElement) => {
          if (node.classList && node.classList.contains('hide-on-export')) {
              return false;
          }
          return true;
      };

      try {
          await document.fonts.ready;
          if (viewMode === 'athlete' && waitForPosterFitRef.current) {
              await waitForPosterFitRef.current();
          }
          
          // SAFARI FIX: Explicitly wait for all images to be decoded/loaded in the specific container
          // This forces Safari to paint the images onto the GPU before the canvas snapshot
          const imgElements = elementRef.current.querySelectorAll('img');
          await Promise.all(Array.from(imgElements).map(async (i) => {
              const img = i as HTMLImageElement;
              // If already loaded and has dimensions, decode it
              if (img.complete && img.naturalWidth > 0) {
                   try { await img.decode(); } catch(e) { /* ignore decode errors for non-decodable formats */ }
                   return;
              }
              // If not loaded, wait for onload with a timeout
              return new Promise((resolve) => {
                  let timeoutId: any;
                  const onComplete = async () => {
                      clearTimeout(timeoutId);
                      try { await img.decode(); } catch(e) {}
                      resolve(true);
                  };
                  img.onload = onComplete as any;
                  img.onerror = () => {
                      clearTimeout(timeoutId);
                      resolve(true);
                  };
                  // 3 second timeout
                  timeoutId = setTimeout(() => {
                      resolve(true);
                  }, 3000);
              });
          }));

          // PHASE 1: WARMUP (Double Shot for Safari)
          // We capture once with low quality to force the browser to rasterize CORS images and put them in cache.
          // This solves the "missing background image on first click" issue.
          try {
              await toPng(elementRef.current, { 
                pixelRatio: 0.1, 
                backgroundColor: '#000000',
                skipAutoScale: true,
                filter: filterFn as any
              });
          } catch (e) { 
              // Ignore errors in warmup
          }

          // Short delay to let the event loop process the image decoding
          await new Promise(resolve => setTimeout(resolve, 300));

          // PHASE 2: REAL CAPTURE
          return await toBlob(elementRef.current, { 
              cacheBust: true, 
              pixelRatio: qualityMultiplier, 
              backgroundColor: '#111111',
              skipAutoScale: true,
              filter: filterFn as any
          });
      } catch (e) { console.error(e); return null; }
  };

  // Chat state
  const [isChatOpen, setIsChatOpen] = useState(false);
  const [chatInput, setChatInput] = useState("");
  const [chatMessages, setChatMessages] = useState<{role: 'user' | 'ai', text: string}[]>([]);
  const [isChatLoading, setIsChatLoading] = useState(false);
  const chatEndRef = useRef<HTMLDivElement>(null);

  // Undo swap state (10s toast)
  const [undoSwap, setUndoSwap] = useState<{
    sectionKey: 'workout1' | 'workout2';
    index: number;
    previousExercise: Exercise;
    newExerciseName: string;
  } | null>(null);
  const undoTimerRef = useRef<any>(null);

  // Kursansicht Fullscreen state
  const [isCourseViewOpen, setIsCourseViewOpen] = useState(false);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isCourseViewOpen) {
        setIsCourseViewOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isCourseViewOpen]);

  const handleSwapExercise = async (sectionKey: 'workout1' | 'workout2', index: number) => {
    const section = plan[sectionKey];
    if (!section) return;

    const exercise = section.exercises[index];
    const previousExercise = { ...exercise };
    const swapId = `${sectionKey}-${index}`;
    setSwapping(swapId);

    // Collect all existing exercise names to exclude them
    const allExercises = [
      ...plan.workout1.exercises,
      ...(plan.workout2?.exercises || [])
    ].map(e => e.name);

    try {
      const effectiveSwapPrefs: UserPreferences = {
        ...prefs,
        trainingNotes: plan.trainingNotes ?? prefs.trainingNotes,
      };
      const newExercise = await getAlternativeExercise(exercise, section.title, effectiveSwapPrefs, allExercises);
      
      const updatedSection = {
        ...section,
        exercises: section.exercises.map((ex, i) => i === index ? newExercise : ex)
      };

      onPlanUpdate({
        ...plan,
        [sectionKey]: updatedSection
      });

      // 10-Sekunden Undo Timer starten
      if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
      setUndoSwap({
        sectionKey,
        index,
        previousExercise,
        newExerciseName: newExercise.name
      });
      undoTimerRef.current = setTimeout(() => {
        setUndoSwap(null);
      }, 10000);
    } catch (error: any) {
      const msg = error?.message || "";
      const isNetwork = error instanceof TypeError || /failed to fetch|networkerror|load failed/i.test(msg);
      setAlertMessage(
        !isNetwork && msg
          ? msg
          : "Verbindung prüfen: Konnte keine Alternative generieren. Bitte versuche es erneut."
      );
    } finally {
      setSwapping(null);
    }
  };

  const handleUndoSwap = () => {
    if (!undoSwap) return;
    const { sectionKey, index, previousExercise } = undoSwap;
    const section = plan[sectionKey];
    if (section) {
      const updatedSection = {
        ...section,
        exercises: section.exercises.map((ex, i) => i === index ? previousExercise : ex)
      };
      onPlanUpdate({
        ...plan,
        [sectionKey]: updatedSection
      });
    }
    if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
    setUndoSwap(null);
  };

  const handleRepUpdate = (sectionKey: 'workout1' | 'workout2', index: number, newReps: string) => {
    const section = plan[sectionKey];
    if (!section) return;

    const updatedSection = {
        ...section,
        exercises: section.exercises.map((ex, i) => i === index ? { ...ex, reps: newReps } : ex)
    };
    
    onPlanUpdate({
        ...plan,
        [sectionKey]: updatedSection
    });
  };
  
  const handleSectionUpdate = (key: keyof WorkoutPlan, newSection: WorkoutSection) => {
      onPlanUpdate({ ...plan, [key]: newSection });
  };
  
  const handleQuoteUpdate = (q: string) => {
      onPlanUpdate({ ...plan, quote: q });
  };

  const handleWeatherUpdate = (field: 'location' | 'temperature', val: string) => {
      onPlanUpdate({ ...plan, weather: { ...plan.weather, [field]: val } });
  };

  const handleCoachChange = (newCoach: Coach) => {
      onPlanUpdate({ ...plan, coach: newCoach });
  };

  // ADDED: Handler to remove or add Finisher section
  const handleToggleFinisher = (enable: boolean) => {
      if (enable) {
          // Restore with defaults
          onPlanUpdate({
              ...plan,
              workout2: {
                  title: "Finisher",
                  duration: "10`",
                  exercises: []
              }
          });
      } else {
          // Remove
          onPlanUpdate({
              ...plan,
              workout2: null
          });
      }
  };

  const handleReorder = (sectionKey: 'workout1' | 'workout2', fromIndex: number, toIndex: number) => {
      const section = plan[sectionKey];
      if (!section) return;

      const updatedExercises = [...section.exercises];
      const [movedItem] = updatedExercises.splice(fromIndex, 1);
      updatedExercises.splice(toIndex, 0, movedItem);

      onPlanUpdate({
          ...plan,
          [sectionKey]: {
              ...section,
              exercises: updatedExercises
          }
      });
  };

  const handleDownload = async () => {
    if (posterRef.current) {
        try {
            // Reusing the robust getImage logic for manual download too
            // Note: This returns a blob, so we convert to URL for download
            const blob = await getImage(posterRef);
            if (!blob) throw new Error("Image generation failed");
            
            const dataUrl = URL.createObjectURL(blob);
            const link = document.createElement('a');
            const suffix = viewMode === 'equipment' ? '-EQUIPMENT' : '';
            link.download = `HYROX-WOD-${plan.scheduledDate}${suffix}.png`;
            link.href = dataUrl;
            link.click();
            URL.revokeObjectURL(dataUrl);
        } catch (err: any) {
            console.error('Download failed:', err);
            setAlertMessage("Download fehlgeschlagen: " + (err.message || "Unbekannter Fehler"));
        }
    }
  };

  // Improved Share Handler: Shares the image file directly if supported
  const handleShare = async () => {
    if (!posterRef.current) return;

    const shareText = `HYROX WORKOUT ${plan.scheduledDate}\n` +
      `WORKOUT 1: ${plan.workout1.title}\n` +
      plan.workout1.exercises.map(e => `- ${e.reps} ${e.name} ${e.weight || ''}`).join('\n') + 
      (plan.workout2 ? `\nWORKOUT 2: ${plan.workout2.title}\n` + plan.workout2.exercises.map(e => `- ${e.reps} ${e.name} ${e.weight || ''}`).join('\n') : '') +
      `\n"${plan.quote}"`;

    try {
        const blob = await getImage(posterRef);
        if (blob) {
            const file = new File([blob], `HYROX-WOD-${plan.scheduledDate}.png`, { type: 'image/png' });
            
            if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
                await navigator.share({
                    files: [file],
                    text: shareText, 
                    title: 'HYROX Workout Plan'
                });
            } else {
                 const dataUrl = URL.createObjectURL(blob);
                 const link = document.createElement('a');
                 link.download = `HYROX-WOD-${plan.scheduledDate}.png`;
                 link.href = dataUrl;
                 link.click();
                 setAlertMessage("Bild gespeichert! Text kopiert.");
                 navigator.clipboard.writeText(shareText);
            }
        }
    } catch (err: any) {
        console.error('Share failed:', err);
        setAlertMessage('Teilen fehlgeschlagen: ' + (err.message || JSON.stringify(err)));
    }
  };



  // Chat Handler
  const handleChatSubmit = async (e: React.FormEvent) => {
      e.preventDefault();
      if (!chatInput.trim()) return;
      
      const userMsg = chatInput;
      setChatInput("");
      setChatMessages(prev => [...prev, {role: 'user', text: userMsg}]);
      setIsChatLoading(true);

      try {
          // Pass current history for context
          const response = await askCoachAI(plan, userMsg, chatMessages);
          setChatMessages(prev => [...prev, {role: 'ai', text: response}]);
      } catch (error) {
          setChatMessages(prev => [...prev, {role: 'ai', text: "Fehler beim Abrufen der Antwort."}]);
      } finally {
          setIsChatLoading(false);
      }
  };

  // Scroll to bottom of chat
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatMessages, isChatOpen]);
  
  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(`HYROX Workout Check this out!`)}`; // Simple text for WA since image sharing via web link is hard

  // Resolve Used Equipment List for Display
  const currentEquipmentList = plan.usedEquipment && plan.usedEquipment.length > 0 
                               ? plan.usedEquipment 
                               : prefs.equipment.split(',').map(s => s.trim());
                               
  const coaches: Coach[] = ['Thomas', 'Simon', 'Martin', 'Lena', 'Maja', 'Jasmin', 'Anna'];

  // RENDER SELECTION LOGIC
  const renderContent = () => {
    if (viewMode === 'athlete') {
      return (
          <div className="flex flex-col items-center gap-6">
             {/* SCALED/RX & EDIT MODE TOOLBAR (OUTSIDE POSTER) */}
             <div className="w-full flex items-center justify-end max-w-md px-2 gap-2.5">
                 {!isEditing && (
                   <div className="flex items-center bg-gray-900 rounded-full p-1 border border-gray-800 shadow-sm">
                     <button 
                       onClick={() => setIsRx(false)}
                       className={`px-3 py-1 text-xs font-bold uppercase rounded-full transition-colors ${!isRx ? 'bg-hyrox-yellow text-black' : 'text-gray-400 hover:text-white'}`}
                     >
                       Scaled
                     </button>
                     <button 
                       onClick={() => setIsRx(true)}
                       className={`px-3 py-1 text-xs font-bold uppercase rounded-full transition-colors ${isRx ? 'bg-hyrox-yellow text-black' : 'text-gray-400 hover:text-white'}`}
                     >
                       Rx
                     </button>
                   </div>
                 )}
                 {isEditing && (
                     <select 
                       value={plan.coach}
                       onChange={(e) => handleCoachChange(e.target.value as Coach)}
                       className="bg-gray-800 text-white text-xs font-bold uppercase tracking-widest px-3 py-1.5 rounded border border-gray-700 focus:border-hyrox-yellow outline-none"
                     >
                        {coaches.map(c => <option key={c} value={c}>{c}</option>)}
                     </select>
                 )}
                 <button 
                    onClick={() => setIsEditing(!isEditing)}
                    className={`flex items-center gap-2 text-xs font-bold uppercase tracking-widest px-3 py-1.5 rounded transition-all ${isEditing ? 'bg-hyrox-yellow text-black' : 'text-gray-400 hover:text-white border border-gray-800 hover:border-gray-700 bg-gray-900/60'}`}
                 >
                    {isEditing ? <SaveIcon className="w-4 h-4" /> : <Edit2Icon className="w-4 h-4" />}
                    {isEditing ? 'Fertig' : 'Bearbeiten'}
                 </button>
             </div>

            <div className="bg-gray-900 p-2 md:p-6 rounded-sm border border-gray-800 shadow-2xl">
               {/* PASSING onRepUpdate to visible poster only */}
               <AthletePoster 
                 ref={posterRef} 
                 plan={plan} 
                 onSwap={handleSwapExercise} 
                 swapping={swapping} 
                 prefs={prefs} 
                 onRepUpdate={handleRepUpdate}
                 isEditing={isEditing}
                 onSectionUpdate={handleSectionUpdate}
                 onQuoteUpdate={handleQuoteUpdate}
                 onWeatherUpdate={handleWeatherUpdate}
                 onToggleFinisher={handleToggleFinisher}
                 isRx={isRx}
                 onRegisterWaitForFit={(fn) => { waitForPosterFitRef.current = fn; }}
               />
            </div>
            {/* Share Buttons */}
            {!isEditing && (
            <div className="flex flex-wrap justify-center gap-4">
                 <button onClick={handleDownload} aria-label="Als Bild speichern" className="flex flex-col items-center gap-1 group focus-visible:ring-2 focus-visible:ring-hyrox-yellow focus-visible:outline-none rounded-lg p-1">
                    <div className="w-12 h-12 bg-gray-800 rounded-full flex items-center justify-center text-white group-hover:bg-gray-600 transition-colors border border-gray-700">
                        {/* Download Icon */}
                        <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/></svg>
                    </div>
                    <span className="text-xs text-gray-400 uppercase font-bold tracking-wider">Save</span>
                </button>
                <div className="w-px h-12 bg-gray-800 mx-2 hidden sm:block"></div>
                
                <button onClick={handleShare} aria-label="Workout teilen" className="flex flex-col items-center gap-1 group focus-visible:ring-2 focus-visible:ring-hyrox-yellow focus-visible:outline-none rounded-lg p-1">
                    <div className="w-12 h-12 bg-gray-800 rounded-full flex items-center justify-center text-white group-hover:bg-green-600 transition-colors border border-gray-700">
                        <ShareIcon className="w-5 h-5" />
                    </div>
                    <span className="text-xs text-gray-400 uppercase font-bold tracking-wider">Share</span>
                </button>

            </div>
            )}
            {!isEditing && (
            <p className="text-xs text-gray-600 max-w-xs text-center">
                Hinweis: 'Share' teilt das Bild direkt (Mobilgeräte). 'Save' speichert es.
            </p>
            )}
            {isEditing && (
             <p className="text-xs text-hyrox-yellow max-w-xs text-center animate-pulse">
                Editiermodus aktiv. Klicke auf Texte um sie zu ändern.
             </p>
            )}
          </div>
      );
    } 
    
    if (viewMode === 'equipment') {
      return (
        <div className="flex flex-col items-center gap-6 animate-fade-in">
           <div className="bg-gray-900 p-2 md:p-6 rounded-sm border border-gray-800 shadow-2xl">
              {/* Reuse posterRef for download functionality on this view too */}
              {/* MODIFIED: Used min-h-[750px] h-auto to prevent list cutoff for long lists */}
              <EquipmentCard ref={posterRef} equipment={currentEquipmentList} className="relative w-full max-w-md mx-auto min-h-[750px] h-auto" />
           </div>
           <div className="flex flex-wrap justify-center gap-4">
                 <button onClick={handleDownload} aria-label="Als Bild speichern" className="flex flex-col items-center gap-1 group focus-visible:ring-2 focus-visible:ring-hyrox-yellow focus-visible:outline-none rounded-lg p-1">
                    <div className="w-12 h-12 bg-gray-800 rounded-full flex items-center justify-center text-white group-hover:bg-gray-600 transition-colors border border-gray-700">
                        <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/></svg>
                    </div>
                    <span className="text-xs text-gray-400 uppercase font-bold tracking-wider">Save List</span>
                </button>
           </div>
        </div>
      );
    }

    // Coach Mode
    return (
        <div className="max-w-4xl mx-auto space-y-6 pb-20 relative">
            
            {/* FLOATING CHAT BUTTON & WINDOW */}
            <div className="fixed bottom-6 right-6 z-50 flex flex-col items-end">
                {/* Chat Window */}
                {isChatOpen && (
                    <div className="mb-4 w-80 md:w-96 bg-gray-900 border border-gray-700 rounded-lg shadow-2xl flex flex-col overflow-hidden animate-fade-in-up origin-bottom-right">
                        <div className="bg-gray-800 p-3 border-b border-gray-700 flex justify-between items-center">
                             <h3 className="text-hyrox-yellow font-display text-lg uppercase tracking-wider flex items-center gap-2">
                                <span className="relative flex h-2 w-2">
                                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-green-400 opacity-75"></span>
                                  <span className="relative inline-flex rounded-full h-2 w-2 bg-green-500"></span>
                                </span>
                                Coach Assistant AI
                            </h3>
                            <button onClick={() => setIsChatOpen(false)} aria-label="Chat schließen" className="text-gray-400 hover:text-white focus-visible:ring-2 focus-visible:ring-hyrox-yellow focus-visible:outline-none rounded p-1">
                                <XIcon className="w-5 h-5" />
                            </button>
                        </div>
                        
                        <div className="p-4 h-80 overflow-y-auto space-y-3 bg-black/50 scrollbar-thin scrollbar-thumb-gray-700 scrollbar-track-transparent">
                            {chatMessages.length === 0 ? (
                                <div className="h-full flex flex-col items-center justify-center text-gray-500 text-sm text-center">
                                    <p className="mb-2">Stelle Fragen zum Workout...</p>
                                    <div className="text-xs italic bg-gray-800 p-2 rounded mb-2">"Wie kann ich Übung X skalieren?"</div>
                                    <div className="text-xs italic bg-gray-800 p-2 rounded">"Zeitmanagement Tipps?"</div>
                                </div>
                            ) : (
                                chatMessages.map((msg, idx) => (
                                    <div key={idx} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                                        <div className={`max-w-[85%] p-3 rounded-lg text-sm ${msg.role === 'user' ? 'bg-blue-600 text-white rounded-br-none' : 'bg-gray-800 text-gray-200 rounded-bl-none border border-gray-700'}`}>
                                            {msg.text}
                                        </div>
                                    </div>
                                ))
                            )}
                             {isChatLoading && (
                                <div className="flex justify-start">
                                     <div className="bg-gray-800 text-gray-400 rounded-lg rounded-bl-none border border-gray-700 p-2 text-xs italic">
                                        Schreibt...
                                     </div>
                                </div>
                            )}
                            <div ref={chatEndRef} />
                        </div>

                        <form onSubmit={handleChatSubmit} className="p-3 bg-gray-800 border-t border-gray-700 flex gap-2">
                            <input 
                                type="text" 
                                value={chatInput}
                                onChange={(e) => setChatInput(e.target.value)}
                                placeholder="Frage..."
                                className="flex-grow bg-black border border-gray-600 rounded px-3 py-2 text-white text-sm focus:border-hyrox-yellow focus:outline-none"
                            />
                            <button 
                                type="submit" 
                                aria-label="Nachricht senden"
                                disabled={!chatInput.trim() || isChatLoading}
                                className="bg-hyrox-yellow text-black font-bold uppercase text-xs px-3 rounded hover:bg-yellow-300 disabled:opacity-50 focus-visible:ring-2 focus-visible:ring-black focus-visible:outline-none"
                            >
                                <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="22" x2="11" y1="2" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>
                            </button>
                        </form>
                    </div>
                )}

                {/* Floating Button */}
                <button 
                    onClick={() => setIsChatOpen(!isChatOpen)}
                    aria-label={isChatOpen ? "Chat schließen" : "Coach Assistant öffnen"}
                    className="w-14 h-14 bg-hyrox-yellow rounded-full shadow-[0_0_15px_rgba(250,204,21,0.5)] flex items-center justify-center text-black hover:scale-110 transition-transform z-50 border-2 border-white/20 focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none"
                >
                    {isChatOpen ? <XIcon className="w-8 h-8" /> : <MessageCircleIcon className="w-8 h-8" />}
                </button>
            </div>

            {/* Coach Cockpit Header & Overview */}
            {(() => {
                const parseMin = (durStr?: string): number => {
                    if (!durStr) return 0;
                    const m = durStr.match(/\d+/);
                    return m ? parseInt(m[0], 10) : 0;
                };

                const bMin = parseMin(plan.briefing?.duration) || 5;
                const wMin = parseMin(plan.warmup?.duration) || 10;
                const w1Min = parseMin(plan.workout1?.duration) || 30;
                const w2Min = plan.workout2 ? (parseMin(plan.workout2.duration) || 10) : 0;
                const cMin = parseMin(plan.cooldown?.duration) || 5;
                const totalMinutes = bMin + wMin + w1Min + w2Min + cMin;

                const fmtMin = (mins: number) => {
                    const h = Math.floor(mins / 60);
                    const m = mins % 60;
                    return h > 0 ? `${h}:${m.toString().padStart(2, '0')}` : `0:${m.toString().padStart(2, '0')}`;
                };

                const startB = 0;
                const startW = startB + bMin;
                const startW1 = startW + wMin;
                const startW2 = startW1 + w1Min;
                const startC = plan.workout2 ? startW2 + w2Min : startW1 + w1Min;

                const timelineItems = [
                    { start: fmtMin(startB), name: 'Briefing', dur: plan.briefing?.duration || `${bMin}'` },
                    { start: fmtMin(startW), name: 'Warmup', dur: plan.warmup?.duration || `${wMin}'` },
                    { start: fmtMin(startW1), name: plan.workout1?.title || 'Workout 1', dur: plan.workout1?.duration || `${w1Min}'` },
                    ...(plan.workout2 ? [{ start: fmtMin(startW2), name: plan.workout2?.title || 'Workout 2', dur: plan.workout2?.duration || `${w2Min}'` }] : []),
                    { start: fmtMin(startC), name: 'Cooldown', dur: plan.cooldown?.duration || `${cMin}'` },
                ];

                return (
                    <div className="bg-gray-900/90 border border-gray-800 rounded-lg p-5 mb-6 shadow-xl print-area">
                        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-gray-800">
                            <div className="min-w-0">
                                <span className="text-xs font-bold text-hyrox-yellow uppercase tracking-widest block mb-1">Coach Cockpit</span>
                                <h2 className={`${(plan.title || '').trim().length > 28 ? 'text-xl sm:text-2xl' : 'text-2xl sm:text-3xl'} font-display font-bold text-white uppercase break-words`}>{plan.title}</h2>
                                <p className="text-gray-400 text-sm mt-0.5 break-words">{plan.description}</p>
                            </div>
                            <div className="flex items-center gap-3 no-print">
                                <button
                                    onClick={() => setIsCourseViewOpen(true)}
                                    className="px-4 py-2 bg-hyrox-yellow text-black font-bold uppercase text-xs tracking-wider rounded flex items-center gap-2 hover:bg-yellow-400 shadow-md transition-all focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none"
                                >
                                    <MaximizeIcon className="w-4 h-4" /> Kursansicht
                                </button>
                                <button
                                    onClick={() => window.print()}
                                    className="px-3.5 py-2 bg-gray-800 text-gray-200 font-bold uppercase text-xs tracking-wider rounded flex items-center gap-2 hover:bg-gray-700 hover:text-white border border-gray-700 transition-all focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none"
                                    title="Cockpit drucken"
                                >
                                    <PrinterIcon className="w-4 h-4" /> Drucken
                                </button>
                            </div>
                        </div>

                        {/* Gesamtdauer & Zeitplan als Zeile pro Sektion */}
                        <div className="pt-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
                            <div className="flex items-center gap-2">
                                <span className="text-xs uppercase font-bold text-gray-400">Gesamtdauer:</span>
                                <span className="text-base font-display font-bold text-hyrox-yellow flex items-center gap-1.5">
                                    <TimerIcon className="w-4 h-4" /> {totalMinutes} Min.
                                </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5 text-xs text-gray-300">
                                <span className="text-gray-500 uppercase font-bold text-[11px] mr-1">Zeitplan:</span>
                                {timelineItems.map((item, idx) => (
                                    <React.Fragment key={idx}>
                                        <span className="inline-flex items-center gap-1 bg-black/40 px-2 py-0.5 rounded border border-gray-800">
                                            <strong className="text-hyrox-yellow font-mono">{item.start}</strong>
                                            <span className="text-white font-medium">{item.name}</span>
                                            <span className="text-gray-500">({item.dur})</span>
                                        </span>
                                        {idx < timelineItems.length - 1 && <span className="text-gray-600 select-none">·</span>}
                                    </React.Fragment>
                                ))}
                            </div>
                        </div>
                    </div>
                );
            })()}
            
            {(plan.equipmentRationale || plan.trainingNotes) && (
                <div className="bg-gray-900/90 border border-gray-800 border-l-4 border-l-hyrox-yellow p-4 rounded-r-lg mb-6 text-left shadow-lg space-y-2.5">
                    {plan.trainingNotes && (
                        <div className="text-xs sm:text-sm text-yellow-100 bg-yellow-950/30 border border-hyrox-yellow/30 rounded px-3 py-2 break-words">
                            <strong className="text-hyrox-yellow uppercase tracking-wider text-xs mr-1.5">Berücksichtigt:</strong>
                            {plan.trainingNotes}
                        </div>
                    )}
                    {plan.equipmentRationale && (
                        <div>
                            <h4 className="text-xs font-bold text-hyrox-yellow uppercase tracking-wider flex items-center gap-1.5 mb-1.5">
                                <ClipboardIcon className="w-4 h-4" /> Warum dieses Equipment?
                            </h4>
                            <p className="text-sm text-gray-300 leading-relaxed">{plan.equipmentRationale}</p>
                        </div>
                    )}
                </div>
            )}
            
            <CoachSectionCard section={plan.briefing} type="other" icon={<ActivityIcon className="w-5 h-5" />} />
            <CoachSectionCard section={plan.warmup} type="warmup" icon={<ActivityIcon className="w-5 h-5" />} />
            <CoachSectionCard 
                section={plan.workout1} 
                sectionKey="workout1" 
                type="workout" 
                icon={<FlameIcon className="w-5 h-5" />}
                onSwap={(idx) => handleSwapExercise('workout1', idx)}
                swapping={swapping}
            />
            {plan.workout2 && (
                <CoachSectionCard 
                    section={plan.workout2} 
                    sectionKey="workout2" 
                    type="workout" 
                    icon={<FlameIcon className="w-5 h-5" />}
                    onSwap={(idx) => handleSwapExercise('workout2', idx)}
                    swapping={swapping}
                />
            )}
            <CoachSectionCard section={plan.cooldown} type="cooldown" icon={<ActivityIcon className="w-5 h-5" />} />
        </div>
    );
  };

  return (
      <div className="w-full">
         {/* Visible Content Switcher */}
         <div className="flex justify-center mb-8">
            <div className="bg-gray-900/90 backdrop-blur-sm p-1.5 rounded-xl inline-flex border border-gray-800 shadow-xl gap-1">
                <button 
                  onClick={() => setViewMode('athlete')} 
                  className={`flex items-center gap-2 px-5 py-2.5 rounded-lg text-xs font-bold uppercase tracking-wider transition-all ${viewMode === 'athlete' ? 'bg-hyrox-yellow text-black shadow-lg shadow-yellow-500/20' : 'text-gray-400 hover:text-white hover:bg-gray-800/60'}`}
                >
                  <UserIcon className="w-4 h-4" />
                  <span>Athlete Poster</span>
                </button>
                <button 
                  onClick={() => setViewMode('coach')} 
                  className={`flex items-center gap-2 px-5 py-2.5 rounded-lg text-xs font-bold uppercase tracking-wider transition-all ${viewMode === 'coach' ? 'bg-hyrox-yellow text-black shadow-lg shadow-yellow-500/20' : 'text-gray-400 hover:text-white hover:bg-gray-800/60'}`}
                >
                  <TimerIcon className="w-4 h-4" />
                  <span>Coach Cockpit</span>
                </button>
                <button 
                  onClick={() => setViewMode('equipment')} 
                  className={`flex items-center gap-2 px-5 py-2.5 rounded-lg text-xs font-bold uppercase tracking-wider transition-all ${viewMode === 'equipment' ? 'bg-hyrox-yellow text-black shadow-lg shadow-yellow-500/20' : 'text-gray-400 hover:text-white hover:bg-gray-800/60'}`}
                >
                  <ClipboardIcon className="w-4 h-4" />
                  <span>Equipment Setup</span>
                </button>
            </div>
         </div>

         {renderContent()}

         {/* ALERT MODAL */}
         {alertMessage && (
             <div role="dialog" aria-modal="true" className="fixed inset-0 z-[300] flex items-center justify-center bg-black/80 backdrop-blur-sm animate-fade-in">
                 <div className="bg-gray-900 border border-gray-700 p-8 rounded-lg shadow-2xl w-full max-w-md m-4 text-center">
                     <div className="w-16 h-16 bg-red-900/30 text-red-500 rounded-full flex items-center justify-center mx-auto mb-6 border border-red-500/50">
                         <InfoIcon className="w-8 h-8" />
                     </div>
                     <h3 className="text-2xl font-display font-bold text-white uppercase tracking-wider mb-2">Hinweis</h3>
                     <p className="text-gray-400 mb-6">{alertMessage}</p>
                     
                     <button 
                         onClick={() => setAlertMessage(null)}
                         className="w-full py-3 bg-gray-800 text-white rounded hover:bg-gray-700 font-bold uppercase text-sm tracking-wider shadow-lg"
                     >
                         Schließen
                     </button>
                 </div>
             </div>
         )}

         {/* UNDO SWAP TOAST */}
         {undoSwap && (
             <aside 
                 role="status"
                 aria-live="polite"
                 className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[250] bg-gray-900 border border-hyrox-yellow text-white px-4 py-3 rounded-lg shadow-2xl flex items-center gap-3 animate-fade-in text-sm"
             >
                 <span>Übung getauscht: <strong className="text-hyrox-yellow">{undoSwap.newExerciseName}</strong></span>
                 <button
                     onClick={handleUndoSwap}
                     className="bg-hyrox-yellow text-black font-bold px-3 py-1 rounded text-xs uppercase tracking-wider hover:bg-yellow-400 focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none"
                 >
                     Rückgängig
                 </button>
                 <button
                     onClick={() => {
                         if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
                         setUndoSwap(null);
                     }}
                     aria-label="Schließen"
                     className="text-gray-400 hover:text-white p-1"
                 >
                     <XIcon className="w-4 h-4" />
                 </button>
             </aside>
         )}

         {/* KURSANSICHT FULLSCREEN MODAL */}
         {isCourseViewOpen && (
             <div 
                 role="dialog" 
                 aria-modal="true" 
                 className="fixed inset-0 z-[200] bg-black text-white overflow-y-auto p-4 sm:p-8 font-sans animate-fade-in"
             >
                 <div className="max-w-5xl mx-auto pb-16">
                     {/* Top Header */}
                     <div className="flex items-center justify-between pb-6 border-b border-gray-800 mb-6">
                         <div className="min-w-0">
                             <span className="text-xs font-bold text-hyrox-yellow uppercase tracking-widest block mb-1">Cult Fitness · HYROX Kursansicht</span>
                             <h1 className={`${(plan.title || '').trim().length > 28 ? 'text-2xl sm:text-4xl' : 'text-3xl sm:text-5xl'} font-display font-bold uppercase tracking-wider text-white break-words`}>
                                 {plan.title}
                             </h1>
                             <p className="text-gray-400 text-sm mt-1 break-words">{plan.description}</p>
                         </div>
                         <div className="flex items-center gap-3 no-print">
                             <button
                                 onClick={() => window.print()}
                                 className="px-4 py-2 bg-gray-800 hover:bg-gray-700 text-white rounded text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 border border-gray-700 focus-visible:ring-2 focus-visible:ring-hyrox-yellow focus-visible:outline-none"
                             >
                                 <PrinterIcon className="w-4 h-4" /> Drucken
                             </button>
                             <button
                                 onClick={() => setIsCourseViewOpen(false)}
                                 aria-label="Kursansicht schließen"
                                 className="px-4 py-2 bg-hyrox-yellow text-black hover:bg-yellow-400 rounded text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none"
                             >
                                 <XIcon className="w-4 h-4" /> Schließen (Esc)
                             </button>
                         </div>
                     </div>

                     {/* Stationsplan (falls vorhanden) */}
                     {plan.workout1.stations && plan.workout1.stations.length > 0 && (
                         <div className="mb-8 bg-gray-900/70 rounded-xl border border-gray-800 p-5">
                             <h3 className="text-xl font-display font-bold uppercase text-hyrox-yellow flex items-center gap-2 mb-3">
                                 <ActivityIcon className="w-5 h-5" /> Stationsplan & Zirkel-Einteilung
                             </h3>
                             <StationsSchedule stations={plan.workout1.stations} large />
                         </div>
                     )}

                     {/* Sections List in Large Clear Typography */}
                     <div className="space-y-8">
                         {/* Warmup */}
                         <div className="p-6 bg-gray-900/50 rounded-xl border-l-4 border-gray-600">
                             <div className="flex items-center justify-between mb-4">
                                 <h2 className="text-2xl font-display font-bold uppercase text-white flex items-center gap-2">
                                     <ActivityIcon className="w-5 h-5 text-gray-400" /> Warm-Up ({plan.warmup.duration})
                                 </h2>
                             </div>
                             {plan.warmup.coachStrategy && (
                                 <p className="text-sm text-gray-300 italic mb-4 bg-black/40 p-3 rounded">{plan.warmup.coachStrategy}</p>
                             )}
                             <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                 {plan.warmup.exercises.map((ex, idx) => (
                                     <div key={idx} className="bg-black/40 p-3.5 rounded border border-gray-800 flex justify-between items-center text-lg">
                                         <span className="font-bold text-white">{ex.name}</span>
                                         <span className="font-mono text-hyrox-yellow font-bold">{ex.reps}</span>
                                     </div>
                                 ))}
                             </div>
                         </div>

                         {/* Workout 1 */}
                         <div className="p-6 bg-gray-900/50 rounded-xl border-l-4 border-hyrox-yellow">
                             <div className="flex items-center justify-between mb-4">
                                 <h2 className={`${(plan.workout1.title || '').trim().length > 28 ? 'text-2xl' : 'text-3xl'} font-display font-bold uppercase text-white flex flex-wrap items-center gap-2 break-words min-w-0`}>
                                     <FlameIcon className="w-6 h-6 text-hyrox-yellow flex-shrink-0" /> <span className="break-words min-w-0">{plan.workout1.title}</span> <span className="whitespace-nowrap">({plan.workout1.duration})</span>
                                 </h2>
                             </div>
                             {(plan.workout1.athleteStrategy || plan.workout1.coachStrategy) && (
                                 <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mb-5">
                                     {plan.workout1.coachStrategy && (
                                         <div className="p-3 bg-blue-950/40 border-l-2 border-blue-500 rounded text-sm text-blue-200">
                                             <strong className="block text-blue-400 uppercase text-xs mb-1">Coach Strategy</strong>
                                             {plan.workout1.coachStrategy}
                                         </div>
                                     )}
                                     {plan.workout1.athleteStrategy && (
                                         <div className="p-3 bg-yellow-950/30 border-l-2 border-hyrox-yellow rounded text-sm text-yellow-100">
                                             <strong className="block text-hyrox-yellow uppercase text-xs mb-1">Athleten-Strategie</strong>
                                             {plan.workout1.athleteStrategy}
                                         </div>
                                     )}
                                 </div>
                             )}

                             <div className="space-y-4">
                                 {plan.workout1.exercises.map((ex, idx) => (
                                     <div key={idx} className="p-4 bg-black/60 rounded-lg border border-gray-800">
                                         <div className="text-xl font-bold text-white mb-2">{ex.name}</div>
                                         <RxScaledColumns ex={ex} large />
                                         {(ex.techniqueCue || ex.coachNotes) && (
                                             <div className="text-sm text-gray-300 space-y-1 pt-1">
                                                 {ex.techniqueCue && <div><span className="text-hyrox-yellow font-bold uppercase text-xs mr-1.5">Technik:</span> {ex.techniqueCue}</div>}
                                                 {ex.coachNotes && <div><span className="text-blue-400 font-bold uppercase text-xs mr-1.5">Coach:</span> {ex.coachNotes}</div>}
                                             </div>
                                         )}
                                     </div>
                                 ))}
                             </div>
                         </div>

                         {/* Workout 2 if present */}
                         {plan.workout2 && (
                             <div className="p-6 bg-gray-900/50 rounded-xl border-l-4 border-hyrox-yellow">
                                 <div className="flex items-center justify-between mb-4">
                                     <h2 className={`${(plan.workout2.title || '').trim().length > 28 ? 'text-2xl' : 'text-3xl'} font-display font-bold uppercase text-white flex flex-wrap items-center gap-2 break-words min-w-0`}>
                                         <FlameIcon className="w-6 h-6 text-hyrox-yellow flex-shrink-0" /> <span className="break-words min-w-0">{plan.workout2.title}</span> <span className="whitespace-nowrap">({plan.workout2.duration})</span>
                                     </h2>
                                 </div>
                                 <div className="space-y-4">
                                     {plan.workout2.exercises.map((ex, idx) => (
                                         <div key={idx} className="p-4 bg-black/60 rounded-lg border border-gray-800">
                                             <div className="text-xl font-bold text-white mb-2">{ex.name}</div>
                                             <RxScaledColumns ex={ex} large />
                                             {(ex.techniqueCue || ex.coachNotes) && (
                                                 <div className="text-sm text-gray-300 space-y-1 pt-1">
                                                     {ex.techniqueCue && <div><span className="text-hyrox-yellow font-bold uppercase text-xs mr-1.5">Technik:</span> {ex.techniqueCue}</div>}
                                                     {ex.coachNotes && <div><span className="text-blue-400 font-bold uppercase text-xs mr-1.5">Coach:</span> {ex.coachNotes}</div>}
                                                 </div>
                                             )}
                                         </div>
                                     ))}
                                 </div>
                             </div>
                         )}

                         {/* Cooldown */}
                         <div className="p-6 bg-gray-900/50 rounded-xl border-l-4 border-gray-600">
                             <h2 className="text-2xl font-display font-bold uppercase text-white flex items-center gap-2 mb-2">
                                 <ActivityIcon className="w-5 h-5 text-gray-400" /> Cooldown ({plan.cooldown.duration})
                             </h2>
                             {plan.cooldown.coachStrategy && (
                                 <p className="text-sm text-gray-300 italic bg-black/40 p-3 rounded">{plan.cooldown.coachStrategy}</p>
                             )}
                         </div>
                     </div>
                 </div>
             </div>
         )}

       </div>
  );
};
