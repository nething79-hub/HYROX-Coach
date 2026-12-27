import React, { useState, useEffect } from 'react';
import { FitnessLevel, Duration, Focus, UserPreferences, WorkoutPlan, Coach, LocationType, WorkoutFormat, TrainingPlan } from './types';
import { generateWorkoutPlan, getRealWeatherForecast, generateTrainingPlan, fetchSession, setUnauthorizedHandler, logout } from './services/geminiService';
import { WorkoutDisplay } from './components/WorkoutDisplay';
import { AccessGate } from './components/AccessGate';
import { ImageImportModal } from './components/ImageImportModal';
import { TrainingPlanDisplay } from './components/TrainingPlanDisplay';
import { COACH_IMAGES, DEFAULT_EQUIPMENT } from './utils/constants';
import { STRUCTURE_OPTIONS, AUTO_STRUCTURE, isSelectableStructure } from './utils/structureCatalog';
import { DumbbellIcon, RefreshIcon, MapPinIcon, TimerIcon, UserIcon, ClipboardIcon, ActivityIcon, Edit2Icon, CalendarIcon, FlameIcon, CheckCircleIcon, PlusIcon, InfoIcon, XIcon, TrashIcon, UploadCloudIcon } from './components/Icons';

const PREFS_STORAGE_KEY = 'hca_prefs_v1';
const WORKOUT_HISTORY_KEY = 'hyrox_workout_history';
const TRAINING_PLANS_KEY = 'hyrox_training_plans';
const UNAVAILABLE_STORAGE_KEY = 'hca_unavailable_v1';

function safeStorageGet<T>(key: string, fallback: T): T {
  try {
    const item = localStorage.getItem(key);
    return item ? JSON.parse(item) : fallback;
  } catch {
    return fallback;
  }
}

function safeStorageSet(key: string, value: unknown, pruneCallback?: () => unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (err) {
    if (pruneCallback) {
      try {
        const pruned = pruneCallback();
        localStorage.setItem(key, JSON.stringify(pruned));
      } catch {
        /* ignore */
      }
    }
  }
}

const getNowDateTime = () => {
  const d = new Date();
  return {
    date: d.toISOString().split('T')[0],
    time: d.toTimeString().slice(0, 5),
  };
};

const DEFAULT_PREFS: Omit<UserPreferences, 'date' | 'time' | 'skipWeather'> = {
  locationType: 'Outdoor',
  format: 'HYROX',
  level: FitnessLevel.INTERMEDIATE,
  duration: Duration.STANDARD,
  focus: Focus.HYBRID,
  equipment: DEFAULT_EQUIPMENT,
  mustHave: '',
  trainingNotes: '',
  zipCode: '71640',
  coach: 'Thomas',
  participants: 10,
  ygig: false,
  winterStyle: false,
};

function App() {
  const initialNow = getNowDateTime();

  const [prefs, setPrefs] = useState<UserPreferences>({
    ...DEFAULT_PREFS,
    date: initialNow.date,
    time: initialNow.time,
    skipWeather: false,
  });

  const [plan, setPlan] = useState<WorkoutPlan | null>(null);
  const [trainingPlan, setTrainingPlan] = useState<TrainingPlan | null>(null);
  const [activeTab, setActiveTab] = useState<'daily' | 'plan'>('daily');
  const [planWeeks, setPlanWeeks] = useState(4);
  const [planDaysPerWeek, setPlanDaysPerWeek] = useState(3);
  const [planGoal, setPlanGoal] = useState('Allgemeine Fitness verbessern');

  const [loading, setLoading] = useState(false);
  const [loadingType, setLoadingType] = useState<'workout' | 'plan'>('workout');
  const [loadingElapsed, setLoadingElapsed] = useState(0);
  const [cancelNotice, setCancelNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const abortControllerRef = React.useRef<AbortController | null>(null);
  const lastActionRef = React.useRef<(() => void) | null>(null);

  // States for Manual Setup Modal
  const [showManualModal, setShowManualModal] = useState(false);
  const [showImageImport, setShowImageImport] = useState(false);
  const [manualConfig, setManualConfig] = useState<{ date: string; time: string; coach: Coach }>({
    date: initialNow.date,
    time: initialNow.time,
    coach: 'Thomas',
  });

  // History State (Workouts & Training Plans)
  const [showHistory, setShowHistory] = useState(false);
  const [historyTab, setHistoryTab] = useState<'workouts' | 'plans'>('workouts');
  const [history, setHistory] = useState<WorkoutPlan[]>([]);
  const [trainingPlans, setTrainingPlans] = useState<TrainingPlan[]>([]);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [showEquipmentEditor, setShowEquipmentEditor] = useState(false);
  const [unavailableEquipment, setUnavailableEquipment] = useState<string[]>(() =>
    safeStorageGet<string[]>(UNAVAILABLE_STORAGE_KEY, [])
  );

  useEffect(() => {
    safeStorageSet(UNAVAILABLE_STORAGE_KEY, unavailableEquipment);
  }, [unavailableEquipment]);

  // Zugangscode-Gate & Logout
  const [authRequired, setAuthRequired] = useState(false);
  const [needsAccessCode, setNeedsAccessCode] = useState(false);

  // Loading-Timer fuer die Sekundenanzeige
  useEffect(() => {
    if (!loading) {
      setLoadingElapsed(0);
      return;
    }
    const interval = setInterval(() => {
      setLoadingElapsed((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(interval);
  }, [loading]);

  // Escape-Taste schliesst manuelles Modal
  useEffect(() => {
    if (!showManualModal) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowManualModal(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showManualModal]);

  // Auth- & Session-Ueberpruefung
  useEffect(() => {
    let active = true;
    setUnauthorizedHandler(() => {
      if (active) setNeedsAccessCode(true);
    });
    fetchSession().then((sess) => {
      if (active) {
        setAuthRequired(sess.authRequired);
        if (sess.authRequired && !sess.authenticated) {
          setNeedsAccessCode(true);
        }
      }
    });
    return () => {
      active = false;
      setUnauthorizedHandler(null);
    };
  }, []);

  // Einstellungen (ohne date, time, skipWeather) in localStorage merken
  useEffect(() => {
    const { date, time, skipWeather, ...toSave } = prefs;
    safeStorageSet(PREFS_STORAGE_KEY, toSave);
  }, [prefs]);

  // Helper to add quick must-have tags
  const addMustHaveTag = (tag: string) => {
    setPrefs((prev) => {
      if (!prev.mustHave || prev.mustHave.trim() === '') {
        return { ...prev, mustHave: tag };
      }
      if (prev.mustHave.toLowerCase().includes(tag.toLowerCase())) {
        return prev;
      }
      return { ...prev, mustHave: `${prev.mustHave.trim()}, ${tag}` };
    });
  };

  // Helper to add quick training note tags
  const addTrainingNoteTag = (tag: string) => {
    setPrefs((prev) => {
      const current = prev.trainingNotes || '';
      if (!current.trim()) {
        return { ...prev, trainingNotes: tag };
      }
      if (current.toLowerCase().includes(tag.toLowerCase())) {
        return prev;
      }
      return { ...prev, trainingNotes: `${current.trim()}, ${tag}` };
    });
  };

  // Mount: History, Training Plans & gespeicherte Prefs laden + URL-Parameter mergen
  useEffect(() => {
    // 1. Workout History & Training Plans laden
    const savedWorkouts = safeStorageGet<WorkoutPlan[]>(WORKOUT_HISTORY_KEY, []);
    if (Array.isArray(savedWorkouts)) setHistory(savedWorkouts);

    const savedPlans = safeStorageGet<TrainingPlan[]>(TRAINING_PLANS_KEY, []);
    if (Array.isArray(savedPlans)) setTrainingPlans(savedPlans);

    // 2. Gespeicherte Prefs laden und validieren
    const savedPrefs = safeStorageGet<Partial<UserPreferences>>(PREFS_STORAGE_KEY, {});
    const cleanSaved: Partial<UserPreferences> = {};
    if (savedPrefs && typeof savedPrefs === 'object') {
      if (savedPrefs.locationType === 'Indoor' || savedPrefs.locationType === 'Outdoor') {
        cleanSaved.locationType = savedPrefs.locationType;
      }
      if (typeof savedPrefs.format === 'string') cleanSaved.format = savedPrefs.format;
      if (savedPrefs.level && Object.values(FitnessLevel).includes(savedPrefs.level)) {
        cleanSaved.level = savedPrefs.level;
      }
      if (savedPrefs.duration && Object.values(Duration).includes(savedPrefs.duration)) {
        cleanSaved.duration = savedPrefs.duration;
      }
      if (savedPrefs.focus && Object.values(Focus).includes(savedPrefs.focus)) {
        cleanSaved.focus = savedPrefs.focus;
      }
      if (typeof savedPrefs.equipment === 'string' && savedPrefs.equipment.trim()) {
        cleanSaved.equipment = savedPrefs.equipment;
      }
      if (typeof savedPrefs.mustHave === 'string') cleanSaved.mustHave = savedPrefs.mustHave;
      if (typeof savedPrefs.trainingNotes === 'string') cleanSaved.trainingNotes = savedPrefs.trainingNotes;
      if (typeof savedPrefs.zipCode === 'string' && /^\d{5}$/.test(savedPrefs.zipCode.trim())) {
        cleanSaved.zipCode = savedPrefs.zipCode.trim();
      }
      if (savedPrefs.coach && ["Thomas", "Simon", "Martin", "Lena", "Maja", "Jasmin", "Anna"].includes(savedPrefs.coach)) {
        cleanSaved.coach = savedPrefs.coach;
      }
      if (typeof savedPrefs.participants === 'number' && savedPrefs.participants >= 1 && savedPrefs.participants <= 60) {
        cleanSaved.participants = savedPrefs.participants;
      }
      if (typeof savedPrefs.ygig === 'boolean') cleanSaved.ygig = savedPrefs.ygig;
      if (typeof savedPrefs.winterStyle === 'boolean') cleanSaved.winterStyle = savedPrefs.winterStyle;
    }

    // 3. URL-Parameter auslesen (haben Vorrang vor gespeicherten Prefs!)
    const params = new URLSearchParams(window.location.search);
    const urlUpdates: Partial<UserPreferences> = {};
    const getParam = (key: string) => params.get(key);

    const zipParam = getParam('zip');
    if (zipParam && /^\d{5}$/.test(zipParam.trim())) {
      urlUpdates.zipCode = zipParam.trim();
    }

    const sanitizeParam = (val: string | null, maxLen = 300) => {
      if (!val) return '';
      return val.replace(/[\r\n`<>{}]+/g, ' ').trim().slice(0, maxLen);
    };

    if (getParam('mustHave')) {
      const sanitized = sanitizeParam(getParam('mustHave'), 300);
      if (sanitized) urlUpdates.mustHave = sanitized;
    }
    if (getParam('trainingNotes')) {
      const sanitized = sanitizeParam(getParam('trainingNotes'), 300);
      if (sanitized) urlUpdates.trainingNotes = sanitized;
    }
    if (getParam('participants')) {
      const p = parseInt(getParam('participants')!, 10);
      if (!isNaN(p) && p >= 1 && p <= 60) urlUpdates.participants = p;
    }
    if (getParam('ygig')) urlUpdates.ygig = getParam('ygig') === 'true';
    if (getParam('equipment')) {
      const sanitized = sanitizeParam(getParam('equipment'), 300);
      if (sanitized) urlUpdates.equipment = sanitized;
    }

    const levelParam = getParam('level');
    if (levelParam) {
      const found = Object.values(FitnessLevel).find((v) => v.toLowerCase().includes(levelParam.toLowerCase()));
      if (found) urlUpdates.level = found;
    }

    const durationParam = getParam('duration');
    if (durationParam) {
      const found = Object.values(Duration).find((v) => v.toLowerCase().includes(durationParam.toLowerCase()));
      if (found) urlUpdates.duration = found;
    }

    const focusParam = getParam('focus');
    if (focusParam) {
      const found = Object.values(Focus).find((v) => v.toLowerCase().includes(focusParam.toLowerCase()));
      if (found) urlUpdates.focus = found;
    }

    const coachParam = getParam('coach');
    if (coachParam) {
      const coaches: Coach[] = ["Thomas", "Simon", "Martin", "Lena", "Maja", "Jasmin", "Anna"];
      const found = coaches.find((c) => c.toLowerCase() === coachParam.toLowerCase());
      if (found) urlUpdates.coach = found;
    }

    const formatParam = getParam('format');
    if (formatParam) {
      const formats: WorkoutFormat[] = [
        'HYROX', 'CrossFit', 'Murph', 'Deadly Dozen', 'Hunter McIntyre',
        'Megan Jacoby', 'Mat Fraser', 'Tia-Clair Toomey', 'Rich Froning',
        'Hybrid Pool Workout', 'Custom'
      ];
      const found = formats.find((f) => f.toLowerCase() === formatParam.toLowerCase());
      if (found) urlUpdates.format = found;
    }

    const structureParam = getParam('structure');
    if (structureParam && (structureParam === AUTO_STRUCTURE || isSelectableStructure(structureParam))) {
      urlUpdates.structure = structureParam;
    }

    const now = getNowDateTime();

    setPrefs((prev) => ({
      ...prev,
      ...cleanSaved,
      ...urlUpdates,
      date: now.date,
      time: now.time,
    }));

    setManualConfig((prev) => ({
      ...prev,
      date: now.date,
      time: now.time,
      coach: (urlUpdates.coach || cleanSaved.coach || prev.coach) as Coach,
    }));
  }, []);

  const saveToHistory = (newPlan: WorkoutPlan) => {
    setHistory((prev) => {
      const updated = [newPlan, ...prev.filter((p) => p.id !== newPlan.id)].slice(0, 50);
      safeStorageSet(WORKOUT_HISTORY_KEY, updated, () => updated.slice(0, 25));
      return updated;
    });
  };

  const saveTrainingPlanToHistory = (newPlan: TrainingPlan) => {
    setTrainingPlans((prev) => {
      const updated = [newPlan, ...prev.filter((p) => p.id !== newPlan.id)].slice(0, 20);
      safeStorageSet(TRAINING_PLANS_KEY, updated, () => updated.slice(0, 10));
      return updated;
    });
  };

  const parseErrorMessage = (e: any): string => {
    const msg = e?.message || "";
    const isNetwork = e instanceof TypeError || /failed to fetch|networkerror|load failed/i.test(msg);
    if (isNetwork || !msg) {
      return "Verbindung prüfen: Der Server konnte nicht erreicht werden. Bitte überprüfe deine Verbindung.";
    }
    return msg;
  };

  const handleCancel = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    setLoading(false);
    setCancelNotice("Generierung abgebrochen.");
  };

  const handleLogout = async () => {
    await logout();
    setPlan(null);
    setTrainingPlan(null);
    setShowHistory(false);
    setNeedsAccessCode(true);
  };

  const handleGenerate = async () => {
    if (loading) return; // Doppelklick-Schutz
    lastActionRef.current = () => handleGenerate();
    setLoading(true);
    setLoadingType('workout');
    setError(null);
    setCancelNotice(null);
    setPlan(null);
    setTrainingPlan(null);
    setShowHistory(false);

    const controller = new AbortController();
    abortControllerRef.current = controller;

    // Logic: Force skipWeather if essential data is missing OR if Location is Indoor
    const missingWeatherData = !prefs.zipCode || !prefs.date || !prefs.time || 
                               prefs.zipCode.trim() === '' || 
                               prefs.date.trim() === '' || 
                               prefs.time.trim() === '';
    
    const isIndoor = prefs.locationType === 'Indoor';
    
    const baseEquipmentList = (prefs.equipment || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const availableEquipment = baseEquipmentList
      .filter((item) => !unavailableEquipment.includes(item))
      .join(", ");

    const effectivePrefs = {
      ...prefs,
      equipment: availableEquipment || prefs.equipment,
      skipWeather: prefs.skipWeather || missingWeatherData || isIndoor,
    };

    const recentWorkouts = history.slice(0, 5).map((item) => {
      const ex1 = item.workout1?.exercises?.map((e) => e.name) || [];
      const ex2 = item.workout2?.exercises?.map((e) => e.name) || [];
      return {
        title: item.title || "",
        mainExercises: [...ex1, ...ex2].filter(Boolean).slice(0, 12),
        ...(item.structureId ? { structureId: item.structureId } : {}),
      };
    });

    try {
      const generatedPlan = await generateWorkoutPlan(effectivePrefs, recentWorkouts, controller.signal);
      const planWithMeta: WorkoutPlan = {
        ...generatedPlan,
        id: Date.now().toString(),
        createdAt: Date.now(),
      };
      
      setPlan(planWithMeta);
      saveToHistory(planWithMeta);
    } catch (e: any) {
      if (e?.name === 'AbortError' || controller.signal.aborted) {
        setCancelNotice("Generierung abgebrochen.");
        return;
      }
      setError(parseErrorMessage(e));
    } finally {
      setLoading(false);
    }
  };

  // Fuer den Bild-Import: heute nicht verfuegbare Geraete ausblenden (wie bei handleGenerate)
  const getImageImportPrefs = (): UserPreferences => {
    const available = prefs.equipment
      .split(',')
      .map((s) => s.trim())
      .filter((item) => item && !unavailableEquipment.includes(item))
      .join(', ');
    return { ...prefs, equipment: available || prefs.equipment };
  };

  // Workout wurde aus einem Bild ausgelesen (das Bild selbst wird nicht gespeichert)
  const handleImageImported = (importedPlan: WorkoutPlan) => {
    const planWithMeta: WorkoutPlan = {
      ...importedPlan,
      id: Date.now().toString(),
      createdAt: Date.now(),
    };
    setShowImageImport(false);
    setError(null);
    setCancelNotice(null);
    setPlan(planWithMeta);
    saveToHistory(planWithMeta);
  };

  const handleGenerateTrainingPlan = async () => {
    if (loading) return; // Doppelklick-Schutz
    lastActionRef.current = () => handleGenerateTrainingPlan();
    setLoading(true);
    setLoadingType('plan');
    setError(null);
    setCancelNotice(null);
    setPlan(null);
    setTrainingPlan(null);
    setShowHistory(false);

    const controller = new AbortController();
    abortControllerRef.current = controller;

    const baseEquipmentList = (prefs.equipment || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const availableEquipment = baseEquipmentList
      .filter((item) => !unavailableEquipment.includes(item))
      .join(", ");

    const effectivePrefs = {
      ...prefs,
      equipment: availableEquipment || prefs.equipment,
    };

    try {
      const generatedPlan = await generateTrainingPlan(
        effectivePrefs,
        planWeeks,
        planDaysPerWeek,
        planGoal,
        controller.signal
      );
      setTrainingPlan(generatedPlan);
      saveTrainingPlanToHistory(generatedPlan);
    } catch (e: any) {
      if (e?.name === 'AbortError' || controller.signal.aborted) {
        setCancelNotice("Generierung abgebrochen.");
        return;
      }
      setError(parseErrorMessage(e));
    } finally {
      setLoading(false);
    }
  };

  // --- MANUAL PLAN CREATION (EXECUTED FROM MODAL) ---
  const executeManualCreate = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setShowManualModal(false);
    setLoading(true);
    setLoadingType('workout');
    setError(null);
    setCancelNotice(null);
    setShowHistory(false);
    
    const { date, time, coach } = manualConfig;
    
    let weatherString = "N/A";
    let temp = "N/A";
    
    try {
      const fetchedWeather = await getRealWeatherForecast("71640", date, time);
      const tempMatch = fetchedWeather.match(/(\d+)\s*(°C|Grad)/);
      if (tempMatch) {
        temp = tempMatch[0];
      }
      weatherString = fetchedWeather.length > 20 ? fetchedWeather.substring(0, 20) + "..." : fetchedWeather;
      if (temp !== "N/A") {
        weatherString = fetchedWeather.replace(temp, '').trim().replace(/^,\s*/, '');
      }
    } catch (e) {
      console.warn("Manual weather fetch failed", e);
    }

    const manualPlan: WorkoutPlan = {
      id: Date.now().toString(),
      createdAt: Date.now(),
      title: "HYROX WORKOUT",
      description: "Manuell erstellter Trainingsplan",
      weather: {
        location: "Cult Fitness",
        temperature: temp,
        condition: weatherString,
        adjustmentsApplied: "",
      },
      coach: coach,
      scheduledDate: date,
      scheduledTime: time,
      briefing: {
        title: "Briefing",
        duration: "5`",
        exercises: [],
      },
      warmup: {
        title: "Warm Up",
        duration: "10`",
        exercises: [
          { name: "Laufen", reps: "800m", weight: "" },
          { name: "Arm Circles", reps: "20x", weight: "" },
        ],
      },
      workout1: {
        title: "Main Workout",
        duration: "30`",
        exercises: [
          { name: "Exercise 1", reps: "10x", weight: "10 kg" },
        ],
      },
      workout2: {
        title: "Finisher",
        duration: "10`",
        exercises: [],
      },
      cooldown: {
        title: "Cool Down",
        duration: "5`",
        exercises: [
          { name: "Stretching", reps: "5 min", weight: "" },
        ],
      },
      quote: "NO EXCUSES.",
      teaser: "Ein hartes Workout wartet auf dich. Mach dich bereit!",
      usedEquipment: [],
      extremeWeatherSuitability: "",
    };
    
    setPlan(manualPlan);
    setLoading(false);
    saveToHistory(manualPlan);
  };

  const updatePlan = (newPlan: WorkoutPlan) => {
    setPlan(newPlan);
    saveToHistory(newPlan);
  };

  const loadFromHistory = (historyPlan: WorkoutPlan) => {
    setPlan(historyPlan);
    setTrainingPlan(null);
    setShowHistory(false);
  };

  const loadTrainingPlanFromHistory = (tp: TrainingPlan) => {
    setTrainingPlan(tp);
    setPlan(null);
    setShowHistory(false);
  };

  const deleteHistoryItem = (id: string) => {
    setHistory((prev) => {
      const updated = prev.filter((h) => h.id !== id);
      safeStorageSet(WORKOUT_HISTORY_KEY, updated);
      return updated;
    });
  };

  const deleteTrainingPlanItem = (id: string) => {
    setTrainingPlans((prev) => {
      const updated = prev.filter((p) => p.id !== id);
      safeStorageSet(TRAINING_PLANS_KEY, updated);
      return updated;
    });
  };

  const coaches: Coach[] = ["Thomas", "Simon", "Martin", "Lena", "Maja", "Jasmin", "Anna"];
  const equipmentList = prefs.equipment.split(',').map((item) => item.trim());

  // Berechne aktiven Fortschrittsschritt
  const isOutdoorWeather = prefs.locationType === 'Outdoor' && !prefs.skipWeather && Boolean(prefs.zipCode) && Boolean(prefs.date);

  const workoutSteps = [
    isOutdoorWeather ? "Wetterdaten abrufen..." : "Workout-Struktur & Zeiteinteilung planen...",
    "Workout-Struktur & Stationen planen...",
    "Übungen & Stationen zusammenstellen...",
    "Coach-Strategie & Teaser schreiben...",
  ];

  const planSteps = [
    "Trainingsziel & Profil analysieren...",
    "Periodisierung & Wochenstruktur planen...",
    "Einheiten & Rest Days ausarbeiten...",
    "Trainingsplan finalisieren...",
  ];

  const currentSteps = loadingType === 'workout' ? workoutSteps : planSteps;
  const stepDuration = loadingType === 'workout' ? 10 : 15; // 40s / 4 = 10s; 60s / 4 = 15s
  const currentStepIndex = Math.min(3, Math.floor(loadingElapsed / stepDuration));

  return (
    <div className="min-h-screen bg-hyrox-black text-hyrox-light font-sans selection:bg-hyrox-yellow selection:text-black flex flex-col">
      {/* Zugangscode-Gate: erscheint nur, wenn serverseitig APP_ACCESS_CODE gesetzt ist */}
      {needsAccessCode && <AccessGate onSuccess={() => setNeedsAccessCode(false)} />}

      {/* Header */}
      <header className="border-b border-gray-800 bg-hyrox-black/95 sticky top-0 z-50 backdrop-blur-sm">
        <div className="container mx-auto px-3 sm:px-4 h-16 flex items-center justify-between gap-2">
          <button 
            onClick={() => { setPlan(null); setTrainingPlan(null); setShowHistory(false); }}
            aria-label="Zur Startseite"
            className="flex items-center gap-2 cursor-pointer focus-visible:ring-2 focus-visible:ring-hyrox-yellow focus-visible:outline-none rounded-lg p-1 text-left flex-shrink-0"
          >
            <span className="bg-hyrox-yellow text-black p-1 rounded-sm shadow-sm flex-shrink-0">
               <DumbbellIcon className="w-6 h-6" />
            </span>
            <span className="font-display font-bold text-2xl leading-none tracking-wider text-white whitespace-nowrap">
              HYROX<span className="hidden sm:inline text-hyrox-yellow"> COACH ASSIST</span>
            </span>
          </button>
          
          <div className="flex items-center gap-2 sm:gap-3 flex-shrink-0">
            {/* Active Coach Indicator Badge */}
            <div className="hidden sm:flex items-center gap-2 bg-gray-900 border border-gray-800 px-3 py-1 rounded-full text-xs">
              <div className="w-5 h-5 rounded-full overflow-hidden border border-hyrox-yellow">
                <img src={COACH_IMAGES[prefs.coach]} alt={prefs.coach} className="w-full h-full object-cover" />
              </div>
              <span className="text-gray-400">Coach:</span>
              <span className="font-bold text-white uppercase tracking-wider">{prefs.coach}</span>
            </div>

            <button 
              onClick={() => { setShowHistory(!showHistory); setPlan(null); setTrainingPlan(null); }}
              aria-label="History anzeigen"
              className={`flex items-center gap-1.5 sm:gap-2 text-xs sm:text-sm font-bold uppercase tracking-wider px-2.5 sm:px-3 py-1.5 rounded-lg border transition-colors whitespace-nowrap focus-visible:ring-2 focus-visible:ring-hyrox-yellow focus-visible:outline-none min-h-[38px] ${showHistory ? 'text-hyrox-yellow bg-gray-800 border-hyrox-yellow/50' : 'text-gray-300 border-gray-800 hover:border-gray-700 hover:text-white bg-black/40'}`}
            >
              <ActivityIcon className="w-4 h-4 flex-shrink-0" />
              <span>History</span>
              {(history.length > 0 || trainingPlans.length > 0) && (
                <span className="bg-hyrox-yellow text-black text-[10px] font-black px-1.5 py-0.2 rounded-full">
                  {history.length + trainingPlans.length}
                </span>
              )}
            </button>

            {authRequired && (
              <button
                onClick={handleLogout}
                aria-label="Abmelden"
                className="text-xs font-bold uppercase tracking-wider text-gray-400 hover:text-red-400 border border-gray-800 hover:border-red-500/50 px-2.5 sm:px-3 py-1.5 rounded-lg transition-colors whitespace-nowrap focus-visible:ring-2 focus-visible:ring-hyrox-yellow focus-visible:outline-none min-h-[38px]"
              >
                Abmelden
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="container mx-auto px-4 py-8 md:py-12 flex-grow">
        
        {/* WORKOUT AUS BILD */}
        {showImageImport && (
          <ImageImportModal
            prefs={getImageImportPrefs()}
            onClose={() => setShowImageImport(false)}
            onImported={handleImageImported}
          />
        )}

        {/* MANUAL SETUP MODAL */}
        {showManualModal && (
            <div 
              role="dialog"
              aria-modal="true"
              aria-labelledby="manual-modal-title"
              className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 backdrop-blur-sm animate-fade-in px-4"
            >
                <div className="bg-gray-900 border border-gray-700 p-6 rounded-lg shadow-2xl w-full max-w-md">
                    <h3 id="manual-modal-title" className="text-xl font-display font-bold text-white uppercase tracking-wider mb-4 flex items-center gap-2">
                        <Edit2Icon className="w-6 h-6 text-hyrox-yellow" />
                        Manuelles Workout Setup
                    </h3>
                    <p className="text-sm text-gray-400 mb-6">Lege die Eckdaten für das Workout fest. Die Wetterdaten für Cult Fitness werden automatisch abgerufen.</p>
                    
                    <form onSubmit={executeManualCreate} className="space-y-4">
                        <div className="space-y-2">
                            <label className="flex items-center gap-2 text-xs font-bold text-hyrox-yellow uppercase tracking-widest">
                                <UserIcon className="w-3 h-3" /> Coach
                            </label>
                            <select 
                                value={manualConfig.coach}
                                onChange={(e) => setManualConfig({...manualConfig, coach: e.target.value as Coach})}
                                className="w-full bg-black border border-gray-600 rounded px-3 py-2 text-white text-sm focus:border-hyrox-yellow focus:outline-none"
                            >
                                {coaches.map(c => <option key={c} value={c}>{c}</option>)}
                            </select>
                        </div>

                        <div className="grid grid-cols-2 gap-4">
                            <div className="space-y-2">
                                <label className="flex items-center gap-2 text-xs font-bold text-hyrox-yellow uppercase tracking-widest">
                                    <CalendarIcon className="w-3 h-3" /> Datum
                                </label>
                                <input 
                                    type="date"
                                    value={manualConfig.date}
                                    onChange={(e) => setManualConfig({...manualConfig, date: e.target.value})}
                                    className="w-full bg-black border border-gray-600 rounded px-3 py-2 text-white text-sm focus:border-hyrox-yellow focus:outline-none [color-scheme:dark]"
                                />
                            </div>
                            <div className="space-y-2">
                                <label className="flex items-center gap-2 text-xs font-bold text-hyrox-yellow uppercase tracking-widest">
                                    <TimerIcon className="w-3 h-3" /> Uhrzeit
                                </label>
                                <input 
                                    type="time"
                                    value={manualConfig.time}
                                    onChange={(e) => setManualConfig({...manualConfig, time: e.target.value})}
                                    className="w-full bg-black border border-gray-600 rounded px-3 py-2 text-white text-sm focus:border-hyrox-yellow focus:outline-none [color-scheme:dark]"
                                />
                            </div>
                        </div>

                        <div className="flex gap-3 pt-4">
                            <button 
                                type="button" 
                                onClick={() => setShowManualModal(false)}
                                className="flex-1 py-3 bg-gray-800 text-gray-300 rounded hover:bg-gray-700 font-bold uppercase text-xs tracking-wider"
                            >
                                Abbrechen
                            </button>
                            <button 
                                type="submit" 
                                className="flex-1 py-3 bg-hyrox-yellow text-black rounded hover:bg-yellow-300 font-bold uppercase text-xs tracking-wider shadow-[0_0_10px_rgba(250,204,21,0.2)]"
                            >
                                Erstellen
                            </button>
                        </div>
                    </form>
                </div>
            </div>
        )}

        {/* HISTORY VIEW */}
        {showHistory && !plan && !trainingPlan && (
          <div className="animate-fade-in max-w-4xl mx-auto space-y-6">
             <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-gray-800 pb-4">
               <h2 className="text-2xl font-display font-bold text-white uppercase tracking-wider flex items-center gap-2">
                  <ActivityIcon className="w-6 h-6 text-hyrox-yellow" />
                  Verlauf & Gespeicherte Pläne
               </h2>
               
               {/* History Tabs */}
               <div className="flex gap-2 bg-gray-900 p-1 rounded-lg border border-gray-800">
                 <button
                   onClick={() => { setHistoryTab('workouts'); setConfirmDeleteId(null); }}
                   className={`px-4 py-1.5 rounded-md text-xs font-bold uppercase tracking-wider transition-colors ${historyTab === 'workouts' ? 'bg-hyrox-yellow text-black font-black' : 'text-gray-400 hover:text-white'}`}
                 >
                   Workouts ({history.length})
                 </button>
                 <button
                   onClick={() => { setHistoryTab('plans'); setConfirmDeleteId(null); }}
                   className={`px-4 py-1.5 rounded-md text-xs font-bold uppercase tracking-wider transition-colors ${historyTab === 'plans' ? 'bg-hyrox-yellow text-black font-black' : 'text-gray-400 hover:text-white'}`}
                 >
                   Trainingspläne ({trainingPlans.length})
                 </button>
               </div>
             </div>
             
             {historyTab === 'workouts' ? (
               history.length === 0 ? (
                 <div className="text-center py-12 text-gray-500 bg-gray-900 rounded-xl border border-gray-800">
                   <p>Noch keine Workouts gespeichert.</p>
                 </div>
               ) : (
                 <div className="grid gap-4">
                   {history.map((h) => (
                     <div 
                        key={h.id || Math.random()} 
                        onClick={() => loadFromHistory(h)}
                        className="group bg-gray-900 hover:bg-gray-800 border border-gray-800 hover:border-hyrox-yellow/50 p-4 rounded-lg cursor-pointer transition-all flex justify-between items-center"
                     >
                        <div className="flex-grow pr-4">
                          <div className="flex items-center gap-2 mb-1">
                            <span className="text-hyrox-yellow font-bold text-sm uppercase px-2 py-0.5 bg-yellow-900/30 rounded">{h.coach}</span>
                            <span className="text-gray-400 text-xs">{h.scheduledDate} • {h.scheduledTime}</span>
                          </div>
                          <h3 className="text-white font-bold text-lg leading-tight">{h.title}</h3>
                          <p className="text-gray-500 text-sm truncate max-w-md">{h.workout1.title} + {h.workout2 ? h.workout2.title : 'Cooldown'}</p>
                        </div>

                        {confirmDeleteId === h.id ? (
                          <div className="flex items-center gap-2 bg-red-950/60 border border-red-500/50 p-2 rounded-lg" onClick={(e) => e.stopPropagation()}>
                            <span className="text-xs text-red-300 font-bold whitespace-nowrap">Löschen?</span>
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                deleteHistoryItem(h.id!);
                                setConfirmDeleteId(null);
                              }}
                              className="px-2.5 py-1 bg-red-600 hover:bg-red-500 text-white text-xs font-bold rounded uppercase tracking-wider"
                              aria-label="Löschen bestätigen"
                            >
                              Ja
                            </button>
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                setConfirmDeleteId(null);
                              }}
                              className="px-2.5 py-1 bg-gray-800 hover:bg-gray-700 text-gray-300 text-xs font-bold rounded uppercase tracking-wider"
                              aria-label="Löschen abbrechen"
                            >
                              Nein
                            </button>
                          </div>
                        ) : (
                          <button 
                            onClick={(e) => {
                              e.stopPropagation();
                              setConfirmDeleteId(h.id!);
                            }}
                            className="p-2 text-gray-500 hover:text-red-400 transition-colors opacity-80 group-hover:opacity-100 focus-visible:ring-2 focus-visible:ring-hyrox-yellow focus-visible:outline-none rounded"
                            title="Löschen"
                            aria-label="Workout aus Verlauf löschen"
                          >
                             <TrashIcon className="w-4 h-4" />
                          </button>
                        )}
                     </div>
                   ))}
                 </div>
               )
             ) : (
               trainingPlans.length === 0 ? (
                 <div className="text-center py-12 text-gray-500 bg-gray-900 rounded-xl border border-gray-800">
                   <p>Noch keine mehrwöchigen Trainingspläne gespeichert.</p>
                 </div>
               ) : (
                 <div className="grid gap-4">
                   {trainingPlans.map((tp) => (
                     <div
                       key={tp.id || Math.random()}
                       onClick={() => loadTrainingPlanFromHistory(tp)}
                       className="group bg-gray-900 hover:bg-gray-800 border border-gray-800 hover:border-hyrox-yellow/50 p-4 rounded-lg cursor-pointer transition-all flex justify-between items-center"
                     >
                       <div className="flex-grow pr-4">
                         <div className="flex items-center gap-2 mb-1">
                           <span className="text-hyrox-yellow font-bold text-xs uppercase px-2 py-0.5 bg-yellow-900/30 rounded">
                             {tp.weeks.length} Wochen
                           </span>
                           {tp.createdAt && (
                             <span className="text-gray-400 text-xs">
                               {new Date(tp.createdAt).toLocaleDateString()}
                             </span>
                           )}
                         </div>
                         <h3 className="text-white font-bold text-lg leading-tight">{tp.title}</h3>
                         <p className="text-gray-400 text-sm truncate max-w-md">{tp.goal || tp.description}</p>
                       </div>

                       {confirmDeleteId === tp.id ? (
                         <div className="flex items-center gap-2 bg-red-950/60 border border-red-500/50 p-2 rounded-lg" onClick={(e) => e.stopPropagation()}>
                           <span className="text-xs text-red-300 font-bold whitespace-nowrap">Löschen?</span>
                           <button
                             onClick={(e) => {
                               e.stopPropagation();
                               deleteTrainingPlanItem(tp.id!);
                               setConfirmDeleteId(null);
                             }}
                             className="px-2.5 py-1 bg-red-600 hover:bg-red-500 text-white text-xs font-bold rounded uppercase tracking-wider"
                             aria-label="Trainingsplan löschen bestätigen"
                           >
                             Ja
                           </button>
                           <button
                             onClick={(e) => {
                               e.stopPropagation();
                               setConfirmDeleteId(null);
                             }}
                             className="px-2.5 py-1 bg-gray-800 hover:bg-gray-700 text-gray-300 text-xs font-bold rounded uppercase tracking-wider"
                             aria-label="Löschen abbrechen"
                           >
                             Nein
                           </button>
                         </div>
                       ) : (
                         <button 
                           onClick={(e) => {
                             e.stopPropagation();
                             setConfirmDeleteId(tp.id!);
                           }}
                           className="p-2 text-gray-500 hover:text-red-400 transition-colors opacity-80 group-hover:opacity-100 focus-visible:ring-2 focus-visible:ring-hyrox-yellow focus-visible:outline-none rounded"
                           title="Löschen"
                           aria-label="Trainingsplan löschen"
                         >
                            <TrashIcon className="w-4 h-4" />
                         </button>
                       )}
                     </div>
                   ))}
                 </div>
               )
             )}
          </div>
        )}

        {/* Intro / Form Section */}
        {!plan && !trainingPlan && !loading && !showHistory && (
          <div className="animate-fade-in max-w-4xl mx-auto space-y-6">
            
            {/* Main Tabs (Daily WOD vs Training Plan) */}
            <div className="flex items-center justify-between border-b border-gray-800 pb-3">
              <div className="flex gap-3">
                <button 
                  onClick={() => setActiveTab('daily')}
                  className={`px-5 py-2.5 rounded-lg text-sm font-bold uppercase tracking-wider transition-all flex items-center gap-2 ${activeTab === 'daily' ? 'bg-hyrox-yellow text-black shadow-lg shadow-yellow-500/20' : 'text-gray-400 hover:text-white hover:bg-gray-800/60'}`}
                >
                  <FlameIcon className="w-4 h-4" />
                  Daily WOD
                </button>
                <button 
                  onClick={() => setActiveTab('plan')}
                  className={`px-5 py-2.5 rounded-lg text-sm font-bold uppercase tracking-wider transition-all flex items-center gap-2 ${activeTab === 'plan' ? 'bg-hyrox-yellow text-black shadow-lg shadow-yellow-500/20' : 'text-gray-400 hover:text-white hover:bg-gray-800/60'}`}
                >
                  <CalendarIcon className="w-4 h-4" />
                  Mehrwöchiger Plan
                </button>
              </div>

              <div className="hidden sm:flex items-center gap-2 text-xs text-gray-500 font-mono">
                <span>CULT FITNESS</span>
                <span>•</span>
                <span className="text-hyrox-yellow">71640 LB</span>
              </div>
            </div>

            {activeTab === 'daily' ? (
              <div className="space-y-6">
                
                {/* STEP 1: PROFIL & COACH */}
                <div className="bg-hyrox-gray rounded-xl border border-gray-800 p-6 md:p-7 shadow-xl space-y-5">
                  <div className="flex items-center justify-between border-b border-gray-800/80 pb-3">
                    <div className="flex items-center gap-3">
                      <span className="w-7 h-7 rounded-full bg-hyrox-yellow text-black font-black text-xs flex items-center justify-center font-mono shadow-sm">
                        01
                      </span>
                      <h3 className="text-lg font-display font-bold text-white uppercase tracking-wider">
                        Workout-DNA & Coach
                      </h3>
                    </div>
                    <span className="text-xs text-gray-400">Schritt 1 von 3</span>
                  </div>

                  {/* Coach Selector with Photo Avatars */}
                  <div className="space-y-2.5">
                    <label className="flex items-center justify-between text-xs font-bold text-hyrox-yellow uppercase tracking-widest">
                      <span className="flex items-center gap-1.5"><UserIcon className="w-3.5 h-3.5" /> Coach auswählen</span>
                      <span className="text-gray-400 font-normal normal-case">Aktiv: <strong className="text-white uppercase font-bold">{prefs.coach}</strong></span>
                    </label>
                    <div className="grid grid-cols-4 sm:grid-cols-7 gap-2">
                      {coaches.map(c => {
                        const isSelected = prefs.coach === c;
                        const imgSrc = COACH_IMAGES[c];
                        return (
                          <button
                            key={c}
                            type="button"
                            onClick={() => setPrefs({ ...prefs, coach: c })}
                            className={`flex flex-col items-center p-2 rounded-lg border transition-all ${
                              isSelected
                                ? 'bg-hyrox-yellow/15 border-hyrox-yellow shadow-[0_0_14px_rgba(250,204,21,0.25)] scale-[1.03]'
                                : 'bg-black/50 border-gray-800 hover:border-gray-700 hover:bg-black/80'
                            }`}
                          >
                            <div className={`w-11 h-11 rounded-full overflow-hidden mb-1.5 border-2 transition-transform ${isSelected ? 'border-hyrox-yellow ring-2 ring-hyrox-yellow/40' : 'border-gray-700'}`}>
                              <img src={imgSrc} alt={c} className="w-full h-full object-cover" />
                            </div>
                            <span className={`text-[11px] font-bold uppercase tracking-wider truncate w-full text-center ${isSelected ? 'text-hyrox-yellow' : 'text-gray-300'}`}>
                              {c}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Format, Struktur, Fokus, Level, Dauer */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-4 pt-1">
                    <div className="space-y-1.5">
                      <label className="text-xs font-bold text-gray-300 uppercase tracking-wider">Format</label>
                      <select
                        value={prefs.format}
                        onChange={(e) => setPrefs({...prefs, format: e.target.value as WorkoutFormat})}
                        className="w-full bg-black/70 border border-gray-700 rounded-lg p-2.5 text-white text-sm focus:border-hyrox-yellow focus:ring-1 focus:ring-hyrox-yellow outline-none transition-colors"
                      >
                        {['HYROX', 'CrossFit', 'Murph', 'Deadly Dozen', 'Hunter McIntyre', 'Megan Jacoby', 'Mat Fraser', 'Tia-Clair Toomey', 'Rich Froning', 'Hybrid Pool Workout', 'Custom'].map(f => <option key={f} value={f}>{f}</option>)}
                      </select>
                    </div>

                    {/* Struktur aus der Format-Bibliothek (utils/structureCatalog.ts) */}
                    <div className="space-y-1.5">
                      <label className="text-xs font-bold text-gray-300 uppercase tracking-wider">Struktur</label>
                      {(() => {
                        const fixedFormat = prefs.format === 'Murph' || prefs.format === 'Deadly Dozen' || prefs.format === 'Hybrid Pool Workout';
                        const current = prefs.structure || AUTO_STRUCTURE;
                        const selected = STRUCTURE_OPTIONS.find(o => o.id === current);
                        return (
                          <>
                            <select
                              value={fixedFormat ? AUTO_STRUCTURE : current}
                              disabled={fixedFormat}
                              onChange={(e) => setPrefs({...prefs, structure: e.target.value})}
                              title={fixedFormat ? 'Dieses Format hat eine feste Struktur' : (selected?.summary || 'Die App wählt eine passende Struktur, die zuletzt nicht dran war')}
                              className="w-full bg-black/70 border border-gray-700 rounded-lg p-2.5 text-white text-sm focus:border-hyrox-yellow focus:ring-1 focus:ring-hyrox-yellow outline-none transition-colors disabled:opacity-50"
                            >
                              <option value={AUTO_STRUCTURE}>{fixedFormat ? 'Vom Format vorgegeben' : 'Automatisch (abwechselnd)'}</option>
                              {!fixedFormat && STRUCTURE_OPTIONS.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}
                            </select>
                            {!fixedFormat && selected && (
                              <p className="text-[10px] text-gray-500 leading-snug">{selected.summary}</p>
                            )}
                          </>
                        );
                      })()}
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs font-bold text-gray-300 uppercase tracking-wider">Fokus</label>
                      <select
                        value={prefs.focus}
                        onChange={(e) => setPrefs({...prefs, focus: e.target.value as Focus})}
                        className="w-full bg-black/70 border border-gray-700 rounded-lg p-2.5 text-white text-sm focus:border-hyrox-yellow focus:ring-1 focus:ring-hyrox-yellow outline-none transition-colors"
                      >
                        {Object.values(Focus).map(f => <option key={f} value={f}>{f}</option>)}
                      </select>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs font-bold text-gray-300 uppercase tracking-wider">Fitness Level</label>
                      <select 
                        value={prefs.level}
                        onChange={(e) => setPrefs({...prefs, level: e.target.value as FitnessLevel})}
                        className="w-full bg-black/70 border border-gray-700 rounded-lg p-2.5 text-white text-sm focus:border-hyrox-yellow focus:ring-1 focus:ring-hyrox-yellow outline-none transition-colors"
                      >
                        {Object.values(FitnessLevel).map(v => <option key={v} value={v}>{v}</option>)}
                      </select>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs font-bold text-gray-300 uppercase tracking-wider">Dauer</label>
                      <select 
                        value={prefs.duration}
                        onChange={(e) => setPrefs({...prefs, duration: e.target.value as Duration})}
                        className="w-full bg-black/70 border border-gray-700 rounded-lg p-2.5 text-white text-sm focus:border-hyrox-yellow focus:ring-1 focus:ring-hyrox-yellow outline-none transition-colors"
                      >
                        {Object.values(Duration).map(v => <option key={v} value={v}>{v}</option>)}
                      </select>
                    </div>
                  </div>
                </div>

                {/* STEP 2: SETUP & LOCATION */}
                <div className="bg-hyrox-gray rounded-xl border border-gray-800 p-6 md:p-7 shadow-xl space-y-5">
                  <div className="flex items-center justify-between border-b border-gray-800/80 pb-3">
                    <div className="flex items-center gap-3">
                      <span className="w-7 h-7 rounded-full bg-hyrox-yellow text-black font-black text-xs flex items-center justify-center font-mono shadow-sm">
                        02
                      </span>
                      <h3 className="text-lg font-display font-bold text-white uppercase tracking-wider">
                        Setup, Location & Gruppe
                      </h3>
                    </div>
                    <span className="text-xs text-gray-400">Schritt 2 von 3</span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                    {/* Location Segmented Selector */}
                    <div className="space-y-2">
                      <label className="text-xs font-bold text-hyrox-yellow uppercase tracking-widest flex items-center gap-1.5">
                        <MapPinIcon className="w-3.5 h-3.5" /> Trainingsort
                      </label>
                      <div className="grid grid-cols-2 gap-2 bg-black/70 p-1.5 rounded-lg border border-gray-700">
                        <button
                          type="button"
                          onClick={() => setPrefs({...prefs, locationType: 'Indoor'})}
                          className={`py-2.5 px-4 rounded-md text-xs font-bold uppercase tracking-wider transition-all flex items-center justify-center gap-2 ${prefs.locationType === 'Indoor' ? 'bg-hyrox-yellow text-black shadow-md' : 'text-gray-400 hover:text-white'}`}
                        >
                          Indoor (Gym)
                        </button>
                        <button
                          type="button"
                          onClick={() => setPrefs({...prefs, locationType: 'Outdoor'})}
                          className={`py-2.5 px-4 rounded-md text-xs font-bold uppercase tracking-wider transition-all flex items-center justify-center gap-2 ${prefs.locationType === 'Outdoor' ? 'bg-hyrox-yellow text-black shadow-md' : 'text-gray-400 hover:text-white'}`}
                        >
                          Outdoor (Open Air)
                        </button>
                      </div>
                    </div>

                    {/* YGIG & Winter Style Toggles */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {/* YGIG Toggle Card */}
                      <label className="flex items-center justify-between bg-black/50 p-3 rounded-lg border border-gray-700 cursor-pointer hover:border-gray-500 transition-colors">
                        <div>
                          <span className="text-xs text-white font-bold uppercase tracking-wider block">YGIG Modus</span>
                          <span className="text-xs text-gray-300">You Go, I Go (Partner)</span>
                        </div>
                        <div className="relative inline-block w-10 h-5">
                          <input
                            type="checkbox"
                            checked={prefs.ygig}
                            onChange={(e) => setPrefs({...prefs, ygig: e.target.checked})}
                            className="peer sr-only"
                          />
                          <div className="w-10 h-5 bg-gray-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-hyrox-yellow"></div>
                        </div>
                      </label>

                      {/* Winter Style Toggle (Outdoor Only) */}
                      {prefs.locationType === 'Outdoor' ? (
                        <label className="flex items-center justify-between bg-black/50 p-3 rounded-lg border border-gray-700 cursor-pointer hover:border-blue-400 transition-colors">
                          <div>
                            <span className="text-xs text-white font-bold uppercase tracking-wider block">Winter Style</span>
                            <span className="text-[10px] text-blue-300">Kälte- & Nässeschutz</span>
                          </div>
                          <div className="relative inline-block w-10 h-5">
                            <input
                              type="checkbox"
                              checked={prefs.winterStyle}
                              onChange={(e) => setPrefs({...prefs, winterStyle: e.target.checked})}
                              className="peer sr-only"
                            />
                            <div className="w-10 h-5 bg-gray-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-blue-400"></div>
                          </div>
                        </label>
                      ) : (
                        <div className="bg-black/20 p-3 rounded-lg border border-gray-800/40 flex items-center justify-center text-center">
                          <span className="text-[11px] text-gray-500">Hallenbedingungen aktiv</span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Participants Range Slider */}
                  <div className="space-y-2 bg-black/40 p-4 rounded-lg border border-gray-800">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-bold text-gray-300 uppercase tracking-wider flex items-center gap-1.5">
                        <UserIcon className="w-3.5 h-3.5 text-hyrox-yellow" /> Teilnehmeranzahl
                      </label>
                      <div className="text-right">
                        <span className="text-hyrox-yellow font-display font-bold text-xl">{prefs.participants}</span>
                        <span className="text-gray-400 text-xs ml-1">Athleten</span>
                        {prefs.ygig && (
                          <span className="text-xs text-gray-500 ml-2">
                            ({Math.ceil(prefs.participants / 2)} Partner-Teams)
                          </span>
                        )}
                      </div>
                    </div>
                    <input 
                      type="range" 
                      min="1" 
                      max="24" 
                      value={prefs.participants}
                      onChange={(e) => setPrefs({...prefs, participants: parseInt(e.target.value)})}
                      className="w-full h-2 bg-gray-700 rounded-lg appearance-none cursor-pointer accent-hyrox-yellow"
                    />
                    <div className="flex justify-between text-[10px] text-gray-500 font-mono">
                      <span>1 (Solo)</span>
                      <span>8</span>
                      <span>16</span>
                      <span>24 (Großgruppe)</span>
                    </div>
                  </div>

                  {/* Outdoor Environment Panel */}
                  {prefs.locationType === 'Outdoor' && (
                    <div className="bg-blue-950/20 border border-blue-800/40 rounded-lg p-4 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-blue-300 uppercase tracking-wider flex items-center gap-1.5">
                          <MapPinIcon className="w-3.5 h-3.5 text-blue-400" /> Outdoor Bedingungen & Wetter-Prognose
                        </span>
                        <span className="text-[11px] text-blue-400/80 font-mono">Cult Fitness</span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label className="text-xs text-gray-300 uppercase tracking-widest block mb-1">PLZ / Standort</label>
                          <input 
                            type="text" 
                            value={prefs.zipCode}
                            onChange={(e) => setPrefs({...prefs, zipCode: e.target.value})}
                            className="w-full bg-black/60 border border-gray-700 rounded p-2 text-white text-xs focus:border-hyrox-yellow outline-none font-mono"
                          />
                        </div>
                        <div>
                          <label className="text-xs text-gray-300 uppercase tracking-widest block mb-1">Datum</label>
                          <input 
                            type="date" 
                            value={prefs.date}
                            onChange={(e) => setPrefs({...prefs, date: e.target.value})}
                            className="w-full bg-black/60 border border-gray-700 rounded p-2 text-white text-xs focus:border-hyrox-yellow outline-none [color-scheme:dark]"
                          />
                        </div>
                        <div>
                          <label className="text-xs text-gray-300 uppercase tracking-widest block mb-1">Uhrzeit</label>
                          <input 
                            type="time" 
                            value={prefs.time}
                            onChange={(e) => setPrefs({...prefs, time: e.target.value})}
                            className="w-full bg-black/60 border border-gray-700 rounded p-2 text-white text-xs focus:border-hyrox-yellow outline-none [color-scheme:dark]"
                          />
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* STEP 3: INVENTAR & INDIVIDUELLE WÜNSCHE */}
                <div className="bg-hyrox-gray rounded-xl border border-gray-800 p-6 md:p-7 shadow-xl space-y-5">
                  <div className="flex items-center justify-between border-b border-gray-800/80 pb-3">
                    <div className="flex items-center gap-3">
                      <span className="w-7 h-7 rounded-full bg-hyrox-yellow text-black font-black text-xs flex items-center justify-center font-mono shadow-sm">
                        03
                      </span>
                      <h3 className="text-lg font-display font-bold text-white uppercase tracking-wider">
                        Inventar & Must-Haves
                      </h3>
                    </div>
                    <span className="text-xs text-gray-400">Schritt 3 von 3</span>
                  </div>

                  {/* Must Have / Specific Requests with Quick Tags */}
                  <div className="space-y-2">
                    <label className="flex items-center justify-between text-xs font-bold text-hyrox-yellow uppercase tracking-widest">
                      <span className="flex items-center gap-1.5"><ClipboardIcon className="w-3.5 h-3.5" /> Muss enthalten sein (Optional)</span>
                      <span className="text-gray-500 font-normal normal-case">Konkrete Wunsch-Übungen</span>
                    </label>
                    <input 
                      type="text" 
                      value={prefs.mustHave}
                      onChange={(e) => setPrefs({...prefs, mustHave: e.target.value})}
                      placeholder="z.B. Sandbag Lunges, Sled Push, viel Laufen..."
                      className="w-full bg-black/70 border border-gray-700 rounded-lg p-3 text-white focus:border-hyrox-yellow focus:ring-1 focus:ring-hyrox-yellow outline-none transition-colors placeholder-gray-600 text-sm"
                    />

                    {/* Quick Suggestion Tags */}
                    <div className="flex flex-wrap gap-1.5 pt-1 items-center">
                      <span className="text-[10px] uppercase font-bold text-gray-500 mr-1">Schnellwahl:</span>
                      {[
                        'Sandbag Lunges',
                        'Sled Push',
                        'Viel Laufen',
                        'Rower',
                        'SkiErg',
                        'Cycling Bike',
                        'Wallballs',
                        'Burpees over Sandbag',
                        'Tyre Flips',
                        'KB Swings'
                      ].map(tag => (
                        <button
                          key={tag}
                          type="button"
                          onClick={() => addMustHaveTag(tag)}
                          className="px-2.5 py-1 bg-gray-900 border border-gray-700 hover:border-hyrox-yellow rounded text-[11px] text-gray-300 hover:text-white transition-colors flex items-center gap-1 active:scale-95"
                        >
                          <PlusIcon className="w-3 h-3 text-hyrox-yellow" />
                          {tag}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Hinweise für die Planung (optional) */}
                  <div className="space-y-2 pt-1 border-t border-gray-800/70">
                    <label className="flex items-center justify-between text-xs font-bold text-hyrox-yellow uppercase tracking-widest pt-2">
                      <span className="flex items-center gap-1.5"><InfoIcon className="w-3.5 h-3.5" /> Hinweise für die Planung (optional)</span>
                      <span className="text-gray-500 font-normal normal-case">Schonung, Fokus, Phase</span>
                    </label>
                    <input
                      type="text"
                      maxLength={300}
                      value={prefs.trainingNotes || ''}
                      onChange={(e) => setPrefs({ ...prefs, trainingNotes: e.target.value })}
                      placeholder="z. B. schonend für den unteren Rücken, Knie entlasten, Fokus Technik, Wettkampf in 2 Wochen"
                      className="w-full bg-black/70 border border-gray-700 rounded-lg p-3 text-white focus:border-hyrox-yellow focus:ring-1 focus:ring-hyrox-yellow outline-none transition-colors placeholder-gray-600 text-sm"
                    />

                    {/* Quick-Chips für Trainingshinweise */}
                    <div className="flex flex-wrap gap-1.5 pt-1 items-center">
                      <span className="text-[10px] uppercase font-bold text-gray-500 mr-1">Schnellwahl:</span>
                      {[
                        'Rücken schonen',
                        'Knie schonen',
                        'Schulter schonen',
                        'Technik-Fokus',
                        'Deload / locker',
                        'Wettkampf-Vorbereitung'
                      ].map((chip) => (
                        <button
                          key={chip}
                          type="button"
                          onClick={() => addTrainingNoteTag(chip)}
                          className="px-2.5 py-1 bg-gray-900 border border-gray-700 hover:border-hyrox-yellow rounded text-[11px] text-gray-300 hover:text-white transition-colors flex items-center gap-1 active:scale-95"
                        >
                          <PlusIcon className="w-3 h-3 text-hyrox-yellow" />
                          {chip}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Modern Equipment Cockpit */}
                  <div className="bg-black/50 border border-gray-800 rounded-lg p-4 space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-gray-800/80 pb-3">
                      <div className="flex items-center gap-2">
                        <ClipboardIcon className="w-4 h-4 text-hyrox-yellow" />
                        <div>
                          <span className="text-xs font-bold text-white uppercase tracking-wider block">Stamm-Inventar im Gym</span>
                          <span className="text-[11px] text-gray-400">Vollständiger Gerätepark der Box</span>
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => setShowEquipmentEditor(!showEquipmentEditor)}
                          className="text-xs text-gray-400 hover:text-hyrox-yellow flex items-center gap-1 font-bold uppercase tracking-wider transition-colors focus-visible:ring-2 focus-visible:ring-hyrox-yellow focus-visible:outline-none rounded"
                          aria-label={showEquipmentEditor ? 'Editor schließen' : 'Stamm-Inventar bearbeiten'}
                        >
                          <Edit2Icon className="w-3 h-3" />
                          {showEquipmentEditor ? 'Schließen' : 'Stamm-Inventar bearbeiten'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setPrefs((prev) => ({ ...prev, equipment: DEFAULT_EQUIPMENT }))}
                          className="text-xs text-gray-400 hover:text-white hover:underline font-bold uppercase tracking-wider transition-colors focus-visible:ring-2 focus-visible:ring-hyrox-yellow focus-visible:outline-none rounded"
                          aria-label="Inventar auf Standard zurücksetzen"
                        >
                          Auf Standard zurücksetzen
                        </button>
                      </div>
                    </div>

                    {/* Expandable Equipment Textarea (Stamm-Inventar) */}
                    {showEquipmentEditor && (
                      <div className="space-y-2 animate-fade-in bg-gray-900/60 p-3 rounded-lg border border-gray-800">
                        <label className="text-xs text-gray-300 uppercase tracking-wider block font-bold">
                          Stamm-Inventar bearbeiten (kommagetrennt):
                        </label>
                        <textarea 
                          value={prefs.equipment}
                          onChange={(e) => setPrefs({...prefs, equipment: e.target.value})}
                          rows={3}
                          className="w-full bg-black border border-gray-700 rounded-lg p-3 text-gray-200 text-xs font-mono focus:border-hyrox-yellow outline-none"
                        />
                      </div>
                    )}

                    {/* Tagesauswahl: Chips für jedes Gerät */}
                    <div className="space-y-2.5">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div>
                          <span className="text-xs font-bold text-white uppercase tracking-wider block">Tagesauswahl Inventar</span>
                          <span className="text-[11px] text-gray-400">Tippe Geräte an, die heute fehlen</span>
                        </div>
                        {unavailableEquipment.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setUnavailableEquipment([])}
                            className="text-xs text-hyrox-yellow hover:text-yellow-300 font-bold uppercase tracking-wider flex items-center gap-1.5 self-start sm:self-auto py-1.5 px-3 rounded-lg bg-yellow-950/40 border border-yellow-800/60 hover:bg-yellow-900/40 transition-colors focus-visible:ring-2 focus-visible:ring-hyrox-yellow"
                            aria-label="Alle Geräte wieder verfügbar machen"
                          >
                            <RefreshIcon className="w-3.5 h-3.5" />
                            Alle wieder verfügbar ({unavailableEquipment.length} fehlen)
                          </button>
                        )}
                      </div>

                      <div className="flex flex-wrap gap-2 pt-1">
                        {equipmentList.map((item, idx) => {
                          const isUnavailable = unavailableEquipment.includes(item);
                          return (
                            <button
                              key={idx}
                              type="button"
                              onClick={() => {
                                setUnavailableEquipment((prev) =>
                                  prev.includes(item) ? prev.filter((i) => i !== item) : [...prev, item]
                                );
                              }}
                              aria-pressed={isUnavailable}
                              aria-label={`${item}: ${isUnavailable ? 'heute nicht verfügbar (klicken zum Aktivieren)' : 'verfügbar (klicken zum Deaktivieren)'}`}
                              className={`min-h-[44px] px-3.5 py-2 rounded-lg text-xs font-medium font-mono border transition-all flex items-center gap-2 cursor-pointer focus-visible:ring-2 focus-visible:ring-hyrox-yellow focus-visible:outline-none select-none ${
                                isUnavailable
                                  ? 'line-through opacity-40 bg-gray-950 border-red-900/40 text-gray-500 hover:opacity-70'
                                  : 'bg-gray-900/90 border-gray-700 text-gray-200 hover:border-hyrox-yellow hover:text-white'
                              }`}
                            >
                              <span className={`w-2 h-2 rounded-full flex-shrink-0 ${isUnavailable ? 'bg-red-500/50' : 'bg-hyrox-yellow'}`}></span>
                              <span>{item}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Safety / Compliance Badge */}
                    <div className="flex items-center gap-2 pt-2 text-[11px] text-green-400/90 font-medium">
                      <CheckCircleIcon className="w-3.5 h-3.5 flex-shrink-0" />
                      <span>{equipmentList.length - unavailableEquipment.filter(u => equipmentList.includes(u)).length} von {equipmentList.length} Geräten heute aktiv im Einsatz.</span>
                    </div>
                  </div>
                </div>

                {/* CALL TO ACTION BUTTON */}
                <div className="space-y-3 pt-2">
                  <button 
                    onClick={handleGenerate}
                    disabled={loading}
                    aria-label="Workout Generieren"
                    className="w-full py-5 min-h-[44px] bg-hyrox-yellow text-black font-display font-bold text-3xl uppercase tracking-widest rounded-xl hover:bg-yellow-300 transition-all shadow-[0_0_25px_rgba(250,204,21,0.3)] hover:shadow-[0_0_35px_rgba(250,204,21,0.5)] active:scale-[0.99] disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-3 focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none"
                  >
                    <FlameIcon className="w-8 h-8" />
                    Workout Generieren
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowImageImport(true)}
                    disabled={loading}
                    className="w-full py-3.5 min-h-[44px] bg-black/50 border border-gray-700 hover:border-hyrox-yellow text-white rounded-xl font-bold uppercase text-sm tracking-wider transition-colors flex items-center justify-center gap-2 focus-visible:ring-2 focus-visible:ring-hyrox-yellow focus-visible:outline-none"
                  >
                    <UploadCloudIcon className="w-5 h-5 text-hyrox-yellow" />
                    Workout aus Bild erstellen
                  </button>

                  <div className="flex justify-center">
                    <button 
                      onClick={() => setShowManualModal(true)}
                      className="flex items-center gap-2 text-gray-400 hover:text-hyrox-yellow text-xs font-bold uppercase tracking-widest transition-colors py-1"
                    >
                      <Edit2Icon className="w-3.5 h-3.5" />
                      Oder Workout manuell planen
                    </button>
                  </div>
                </div>

              </div>
            ) : (
              /* Training Plan Tab */
              <div className="bg-hyrox-gray rounded-xl border border-gray-800 p-6 md:p-8 shadow-xl space-y-6">
                <div className="flex items-center gap-2 border-b border-gray-800 pb-3">
                  <CalendarIcon className="w-5 h-5 text-hyrox-yellow" />
                  <h3 className="text-xl font-display font-bold text-white uppercase tracking-wider">
                    Mehrwöchigen Trainingsplan erstellen
                  </h3>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="space-y-2">
                    <label className="text-xs font-bold text-hyrox-yellow uppercase tracking-widest">Wochen</label>
                    <input 
                      type="number" 
                      min="1" 
                      max="12" 
                      value={planWeeks}
                      onChange={(e) => setPlanWeeks(parseInt(e.target.value))}
                      className="w-full bg-hyrox-black border border-gray-700 rounded-lg p-3 text-white focus:border-hyrox-yellow outline-none font-mono"
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-xs font-bold text-hyrox-yellow uppercase tracking-widest">Tage pro Woche</label>
                    <input 
                      type="number" 
                      min="1" 
                      max="7" 
                      value={planDaysPerWeek}
                      onChange={(e) => setPlanDaysPerWeek(parseInt(e.target.value))}
                      className="w-full bg-hyrox-black border border-gray-700 rounded-lg p-3 text-white focus:border-hyrox-yellow outline-none font-mono"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="text-xs font-bold text-hyrox-yellow uppercase tracking-widest">Trainingsziel</label>
                  <input 
                    type="text" 
                    value={planGoal}
                    onChange={(e) => setPlanGoal(e.target.value)}
                    placeholder="z.B. HYROX Pro Vorbereitung, Kraftaufbau, Ausdauer-Fokus..."
                    className="w-full bg-hyrox-black border border-gray-700 rounded-lg p-3 text-white focus:border-hyrox-yellow outline-none text-sm"
                  />
                </div>

                <button 
                  onClick={handleGenerateTrainingPlan}
                  disabled={loading}
                  aria-label="Trainingsplan Generieren"
                  className="w-full py-4 min-h-[44px] bg-hyrox-yellow text-black font-display font-bold text-2xl uppercase tracking-widest rounded-xl hover:bg-yellow-300 transition-colors shadow-[0_0_20px_rgba(250,204,21,0.3)] hover:shadow-[0_0_30px_rgba(250,204,21,0.5)] active:scale-[0.99] disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none"
                >
                  <CalendarIcon className="w-6 h-6" />
                  Trainingsplan Generieren
                </button>
              </div>
            )}
          </div>
        )}

        {/* Loading State mit zeitbasierten Schritten & Sekundenanzeige */}
        {loading && (
           <div className="flex flex-col items-center justify-center min-h-[50vh] space-y-6 max-w-md mx-auto text-center px-4 animate-fade-in">
             <div className="relative w-24 h-24">
               <div className="absolute top-0 left-0 w-full h-full border-4 border-gray-800 rounded-full"></div>
               <div className="absolute top-0 left-0 w-full h-full border-4 border-hyrox-yellow rounded-full animate-spin border-t-transparent"></div>
               <div className="absolute inset-0 flex items-center justify-center font-mono font-bold text-hyrox-yellow text-lg">
                 {loadingElapsed}s
               </div>
             </div>

             <div className="space-y-1">
               <h3 className="font-display text-2xl uppercase tracking-wider text-white">
                 {loadingType === 'workout' ? 'Workout wird generiert' : 'Trainingsplan wird generiert'}
               </h3>
               <p className="text-xs font-sans text-gray-400">
                 Erwartete Dauer ca. {loadingType === 'workout' ? '40' : '60'} Sekunden
               </p>
             </div>

             {/* Phasenanzeige */}
             <div className="w-full bg-gray-900 border border-gray-800 rounded-xl p-4 text-left space-y-2.5">
               {currentSteps.map((step, idx) => {
                 const isDone = idx < currentStepIndex;
                 const isActive = idx === currentStepIndex;
                 return (
                   <div 
                     key={idx} 
                     className={`flex items-center gap-3 text-xs transition-colors ${
                       isActive 
                         ? 'text-hyrox-yellow font-bold animate-pulse' 
                         : isDone 
                         ? 'text-gray-400' 
                         : 'text-gray-600'
                     }`}
                   >
                     <div className={`w-4 h-4 rounded-full flex items-center justify-center text-[10px] font-bold ${
                       isDone 
                         ? 'bg-green-500/20 text-green-400 border border-green-500/40' 
                         : isActive 
                         ? 'bg-yellow-500/20 text-hyrox-yellow border border-yellow-500/50' 
                         : 'bg-gray-800 text-gray-500 border border-gray-700'
                     }`}>
                       {isDone ? '✓' : idx + 1}
                     </div>
                     <span>{step}</span>
                   </div>
                 );
               })}
             </div>

             {/* Abbrechen-Button */}
             <button
               onClick={handleCancel}
               aria-label="Generierung abbrechen"
               className="px-6 py-2.5 border border-gray-700 hover:border-red-500/70 text-xs font-bold uppercase tracking-wider text-gray-300 hover:text-red-400 rounded-lg transition-colors min-h-[44px] focus-visible:ring-2 focus-visible:ring-hyrox-yellow focus-visible:outline-none"
             >
               Generierung abbrechen
             </button>
           </div>
        )}

        {/* Dezent-Hinweis bei Abbruch */}
        {cancelNotice && !loading && (
          <div className="max-w-xl mx-auto mb-6 p-4 bg-gray-900 border border-gray-700 rounded-lg flex items-center justify-between text-gray-300 text-sm animate-fade-in shadow-xl">
            <div className="flex items-center gap-2">
              <InfoIcon className="w-4 h-4 text-hyrox-yellow flex-shrink-0" />
              <span>{cancelNotice}</span>
            </div>
            <button 
              onClick={() => setCancelNotice(null)} 
              aria-label="Hinweis schließen"
              className="text-gray-500 hover:text-white p-1"
            >
              <XIcon className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Echte Fehlermeldung mit Wiederholungs-Button */}
        {error && !loading && (
          <div className="max-w-xl mx-auto text-center bg-red-950/40 border border-red-500/50 p-6 rounded-xl space-y-4 animate-fade-in shadow-2xl">
            <div className="w-12 h-12 bg-red-900/30 text-red-400 rounded-full flex items-center justify-center mx-auto border border-red-500/30">
              <InfoIcon className="w-6 h-6" />
            </div>
            <p className="text-red-300 text-sm font-medium leading-relaxed">{error}</p>
            <div className="flex flex-wrap justify-center gap-3 pt-2">
              {lastActionRef.current && (
                <button 
                  onClick={() => {
                    setError(null);
                    lastActionRef.current?.();
                  }}
                  aria-label="Aktion erneut versuchen"
                  className="px-6 py-3 min-h-[44px] bg-hyrox-yellow text-black font-bold uppercase tracking-wider text-xs rounded-lg hover:bg-yellow-300 transition-colors shadow-lg shadow-yellow-500/20 focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none"
                >
                  Erneut versuchen
                </button>
              )}
              <button 
                onClick={() => setError(null)}
                aria-label="Fehlermeldung schließen"
                className="px-5 py-3 min-h-[44px] bg-gray-800 text-gray-300 font-bold uppercase tracking-wider text-xs rounded-lg hover:bg-gray-700 transition-colors focus-visible:ring-2 focus-visible:ring-hyrox-yellow focus-visible:outline-none"
              >
                Schließen
              </button>
            </div>
          </div>
        )}

        {/* Result View */}
        {plan && !loading && (
          <div className="space-y-8">
             <button 
                onClick={() => setPlan(null)}
                className="flex items-center gap-2 text-gray-400 hover:text-hyrox-yellow transition-colors font-mono text-sm uppercase tracking-wide mb-4"
              >
                <RefreshIcon className="w-4 h-4" /> Zurück zum Planer
              </button>
            <WorkoutDisplay plan={plan} onPlanUpdate={updatePlan} onRegenerate={handleGenerate} prefs={prefs} />
          </div>
        )}

        {/* Training Plan View */}
        {trainingPlan && !loading && (
          <TrainingPlanDisplay plan={trainingPlan} onBack={() => setTrainingPlan(null)} />
        )}

      </main>

      {/* Footer */}
      <footer className="border-t border-gray-800 py-8 mt-auto bg-black">
        <div className="container mx-auto px-4 text-center text-gray-600 text-sm flex flex-col items-center gap-2">
          <p>&copy; {new Date().getFullYear()} HYROX Coach Assist. Train hard. No Excuses.</p>
          <a href="https://www.thomas-nething.de" target="_blank" rel="noopener noreferrer" className="text-hyrox-yellow hover:text-white transition-colors">
            www.thomas-nething.de
          </a>
        </div>
      </footer>
    </div>
  );
}

export default App;