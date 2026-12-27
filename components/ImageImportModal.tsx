import React, { useEffect, useRef, useState } from 'react';
import { UserPreferences, WorkoutPlan } from '../types';
import { generateWorkoutFromImage, ImageImportMode } from '../services/geminiService';
import { UploadCloudIcon, TrashIcon } from './Icons';

interface ImageImportModalProps {
  prefs: UserPreferences;
  onClose: () => void;
  onImported: (plan: WorkoutPlan) => void;
}

const MAX_EDGE = 2048;

/**
 * Verkleinert das Bild im Browser und wandelt es in JPEG um.
 * Entfernt dabei auch Metadaten wie GPS-Koordinaten.
 */
const prepareImage = (file: File): Promise<string> =>
  new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const scale = Math.min(1, MAX_EDGE / Math.max(img.naturalWidth, img.naturalHeight));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
      const ctx = canvas.getContext('2d');
      if (!ctx) return reject(new Error('Canvas nicht verfügbar'));
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL('image/jpeg', 0.88));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Bild nicht lesbar'));
    };
    img.src = url;
  });

const MODES: { id: ImageImportMode; title: string; text: string }[] = [
  { id: 'adapt', title: 'An unser Gym anpassen', text: 'Fehlende Geräte werden ersetzt' },
  { id: 'exact', title: '1:1 übernehmen', text: 'Genau wie auf dem Bild' },
];

/** Zeitbasierte Anzeige (die KI meldet keinen echten Fortschritt), wie beim normalen Generieren. */
const STEP_SECONDS = 10;
const SLOW_AFTER_SECONDS = 60;

const ImportProgress: React.FC<{ mode: ImageImportMode; outdoor: boolean }> = ({ mode, outdoor }) => {
  const [elapsed, setElapsed] = useState(0);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    boxRef.current?.scrollIntoView({ block: 'nearest' });
    const start = Date.now();
    const timer = setInterval(() => setElapsed(Math.floor((Date.now() - start) / 1000)), 500);
    return () => clearInterval(timer);
  }, []);

  const steps = [
    outdoor ? 'Bild hochladen & Wetter abrufen...' : 'Bild hochladen...',
    'Übungen, Runden & Gewichte lesen...',
    mode === 'adapt' ? 'Mit eurem Inventar abgleichen...' : 'Ins Poster-Format übertragen...',
    'Coach-Hinweise schreiben...',
  ];
  const current = Math.min(steps.length - 1, Math.floor(elapsed / STEP_SECONDS));

  return (
    <div ref={boxRef} className="flex items-center gap-4 bg-black/50 border border-gray-700 rounded-lg p-4">
      <div className="relative w-16 h-16 flex-shrink-0" aria-hidden="true">
        <div className="absolute inset-0 border-4 border-gray-800 rounded-full"></div>
        <div className="absolute inset-0 border-4 border-hyrox-yellow rounded-full animate-spin border-t-transparent"></div>
        <div className="absolute inset-0 flex items-center justify-center font-mono font-bold text-hyrox-yellow text-sm">{elapsed}s</div>
      </div>
      <div className="min-w-0">
        <p role="status" className="text-sm font-bold text-white">{steps[current]}</p>
        <p className="text-xs text-gray-400 mt-1">
          {elapsed < SLOW_AFTER_SECONDS
            ? 'Das kann bis zu einer Minute dauern.'
            : 'Dauert länger als üblich, läuft aber noch. Du kannst jederzeit abbrechen.'}
        </p>
        <div className="flex gap-1.5 mt-2.5" aria-hidden="true">
          {steps.map((step, i) => (
            <span
              key={step}
              className={`h-1.5 w-8 rounded-full ${i < current ? 'bg-hyrox-yellow' : i === current ? 'bg-hyrox-yellow animate-pulse' : 'bg-gray-700'}`}
            />
          ))}
        </div>
      </div>
    </div>
  );
};

/**
 * Das Bild liegt nur im State dieses Dialogs. Es landet weder im
 * localStorage noch in der History und ist mit dem Schliessen weg.
 */
export const ImageImportModal: React.FC<ImageImportModalProps> = ({ prefs, onClose, onImported }) => {
  const [image, setImage] = useState<string | null>(null);
  const [mode, setMode] = useState<ImageImportMode>('adapt');
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  // Laufende Anfrage beenden, wenn der Dialog verschwindet
  useEffect(() => () => abortRef.current?.abort(), []);

  const loadFile = async (file?: File | null) => {
    if (!file || busy) return;
    setError(null);
    try {
      setImage(await prepareImage(file));
    } catch {
      setError('Dieses Bild kann nicht gelesen werden. Bitte JPG, PNG oder einen Screenshot verwenden.');
    }
  };

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const file = Array.from(e.clipboardData?.files ?? []).find(f => f.type.startsWith('image/'));
      if (file) {
        e.preventDefault();
        loadFile(file);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('paste', onPaste);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('paste', onPaste);
      window.removeEventListener('keydown', onKey);
    };
  }, [busy, onClose]);

  const submit = async () => {
    if (!image || busy) return;
    const controller = new AbortController();
    abortRef.current = controller;
    setBusy(true);
    setError(null);
    try {
      const plan = await generateWorkoutFromImage(image.split(',')[1], prefs, mode, controller.signal);
      if (!controller.signal.aborted) onImported(plan);
    } catch (e) {
      if (controller.signal.aborted) return;
      // TypeError = Netzwerkfehler von fetch, dessen Text ist fuer Nutzer unbrauchbar
      setError(e instanceof Error && !(e instanceof TypeError) ? e.message : 'Keine Verbindung. Bitte erneut versuchen.');
      setBusy(false);
    }
  };

  return (
    // z-[90]: bleibt unter dem AccessGate (z-[100]), falls der Zugangscode ablaeuft
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/80 backdrop-blur-sm animate-fade-in p-4">
      <div role="dialog" aria-modal="true" aria-labelledby="image-import-title" className="bg-gray-900 border border-gray-700 p-6 rounded-lg shadow-2xl w-full max-w-md max-h-full overflow-y-auto space-y-5">
        <div>
          <h3 id="image-import-title" className="text-xl font-display font-bold text-white uppercase tracking-wider flex items-center gap-2">
            <UploadCloudIcon className="w-6 h-6 text-hyrox-yellow" />
            Workout aus Bild
          </h3>
          <p className="text-sm text-gray-400 mt-1">
            Screenshot oder Foto mit einem Workout hochladen, z.B. aus Instagram.
          </p>
        </div>

        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            loadFile(e.target.files?.[0]);
            e.target.value = '';
          }}
        />

        {image ? (
          <div className="relative bg-black rounded-lg border border-gray-700 flex justify-center overflow-hidden">
            <img src={image} alt="Ausgewähltes Workout" className={`max-h-72 object-contain rounded-lg transition-opacity ${busy ? 'opacity-60' : ''}`} />
            {busy && <div className="image-scan-line" aria-hidden="true" />}
            {!busy && (
              <button
                type="button"
                onClick={() => setImage(null)}
                aria-label="Bild entfernen"
                className="absolute top-2 right-2 p-2 rounded-full bg-black/80 border border-gray-600 text-gray-300 hover:text-red-400"
              >
                <TrashIcon className="w-4 h-4" />
              </button>
            )}
          </div>
        ) : (
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              loadFile(e.dataTransfer.files?.[0]);
            }}
            className={`w-full py-10 px-4 rounded-lg border-2 border-dashed text-center transition-colors ${dragging ? 'border-hyrox-yellow bg-hyrox-yellow/10' : 'border-gray-600 bg-black/50 hover:border-hyrox-yellow'}`}
          >
            <span className="block text-white font-bold">Bild auswählen</span>
            <span className="block text-xs text-gray-400 mt-1">oder hierher ziehen bzw. mit Strg/Cmd + V einfügen</span>
          </button>
        )}

        {busy ? (
          <ImportProgress mode={mode} outdoor={prefs.locationType === 'Outdoor'} />
        ) : (
          <>
            <div className="grid grid-cols-2 gap-2">
              {MODES.map(m => (
                <button
                  key={m.id}
                  type="button"
                      aria-pressed={mode === m.id}
                  onClick={() => setMode(m.id)}
                  className={`p-3 rounded-lg border text-left transition-colors ${mode === m.id ? 'border-hyrox-yellow bg-hyrox-yellow/15' : 'border-gray-700 bg-black/50 hover:border-gray-500'}`}
                >
                  <span className={`block text-xs font-bold uppercase tracking-wider ${mode === m.id ? 'text-hyrox-yellow' : 'text-white'}`}>{m.title}</span>
                  <span className="block text-xs text-gray-400 mt-1">{m.text}</span>
                </button>
              ))}
            </div>

            <p className="text-xs text-gray-400">
              Coach, Level, Ort, Teilnehmer und Trainingshinweise kommen aus dem Planer. Das Bild geht nur zum Auslesen an Google Gemini und wird in der App nicht gespeichert.
            </p>
          </>
        )}

        {error && <p role="alert" className="text-sm text-red-400">{error}</p>}

        <div className="flex gap-3">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 py-3 bg-gray-800 text-gray-300 rounded hover:bg-gray-700 font-bold uppercase text-xs tracking-wider"
          >
            Abbrechen
          </button>
          <button
            type="button"
            onClick={submit}
            disabled={!image || busy}
            className="flex-1 py-3 bg-hyrox-yellow text-black rounded hover:bg-yellow-300 font-bold uppercase text-xs tracking-wider disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {busy ? 'Wird gelesen…' : 'Erstellen'}
          </button>
        </div>
      </div>
    </div>
  );
};
