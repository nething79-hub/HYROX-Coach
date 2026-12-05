// Formatierungs-Helfer fuer Uebungen auf dem Poster.
// Aus components/WorkoutDisplay.tsx ausgelagert, damit Block-Renderer sie mitnutzen koennen.

/** Erhoeht/verringert die Zahl am Anfang eines Rep-Strings in sinnvollen Schritten. */
export const adjustRepsString = (str: string, increment: boolean): string => {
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

/** Gewicht fuer Rx/Scaled; Bodyweight-Angaben werden ausgeblendet. */
export const getWeightToDisplay = (weight?: string, weightScaled?: string, isRx?: boolean) => {
  const w = !isRx && weightScaled ? weightScaled : weight;
  if (!w) return null;
  const lower = w.toLowerCase().trim();
  if (lower === 'bw' || lower === 'bodyweight' || lower === 'körpergewicht' || lower === '-') return null;
  // "0 kg", "0 | 0 kg" (aeltere Workouts) nicht anzeigen
  if (/^0+([.,]0+)?\s*(kg)?(\s*\|\s*0+([.,]0+)?\s*(kg)?)?$/.test(lower)) return null;
  return w;
};
