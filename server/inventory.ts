/**
 * Strukturiertes Inventar.
 *
 * Der Equipment-String aus dem Formular ("2 Rower, 4x Sandbags (10/20kg), KB je 2× (8/12/16)")
 * wird in Eintraege mit Stueckzahl und Gewichten zerlegt. Daraus rechnet der Server
 * vor, wie viele Personen gleichzeitig an einem Geraet arbeiten koennen, statt das
 * der KI zu ueberlassen.
 */

export type InventoryKind = "erg" | "run" | "sled" | "weight" | "bodyweight" | "other";

export interface InventoryItem {
  /** Original-Eintrag */
  raw: string;
  /** Name ohne Mengen- und Gewichtsangaben */
  name: string;
  /** Anzahl gleichzeitig nutzbarer Geraete (bei "je 2x" pro Gewichtsstufe) */
  count?: number;
  /** true bei "je 2x (8/12/16)": count gilt pro Gewicht */
  perWeight?: boolean;
  weights: string[];
  kind: InventoryKind;
}

const KIND_KEYWORDS: [InventoryKind, string[]][] = [
  ["run", ["run", "lauf"]],
  ["erg", ["rower", "row erg", "rowerg", "skierg", "ski erg", "bike", "cycling", "skillmill", "ergo", "assault", "echo"]],
  ["sled", ["sled", "schlitten", "sandbag", "tyre", "reifen", "yoke"]],
  ["weight", ["kb", "kettlebell", "db", "dumbbell", "lh", "barbell", "langhantel", "plate", "scheibe", "wallball", "hantel"]],
  ["bodyweight", ["trx", "dipp", "dip", "springseil", "rope", "gummi", "band", "bänder", "wall", "klimmzug", "pull-up", "matte", "box"]],
];

const detectKind = (lower: string): InventoryKind => {
  for (const [kind, keys] of KIND_KEYWORDS) {
    if (keys.some((k) => new RegExp(`(^|[^a-zäöü])${k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`).test(lower))) return kind;
  }
  return "other";
};

/** Splittet an Kommas, aber nicht innerhalb von Klammern. */
const splitTopLevel = (s: string): string[] => {
  const out: string[] = [];
  let depth = 0;
  let cur = "";
  for (const ch of s) {
    if (ch === "(") depth++;
    if (ch === ")") depth = Math.max(0, depth - 1);
    if (ch === "," && depth === 0) {
      out.push(cur);
      cur = "";
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out.map((x) => x.trim()).filter(Boolean);
};

export const parseInventoryItem = (raw: string): InventoryItem => {
  let rest = raw.trim();
  const lower = rest.toLowerCase();

  // Gewichte / Varianten in Klammern: "(8/12/16)", "(10/20kg)", "(40kg/25kg)"
  let weights: string[] = [];
  const paren = rest.match(/\(([^)]*)\)/);
  if (paren) {
    weights = paren[1]
      .split(/[\/|;]+/)
      .map((w) => w.trim())
      .filter(Boolean);
    rest = rest.replace(paren[0], " ");
  }

  let count: number | undefined;
  let perWeight = false;

  // "je 2×", "je 2x", "je 4x"
  const je = rest.match(/\bje\s*(\d+)\s*[x×]?/i);
  if (je) {
    count = parseInt(je[1], 10);
    perWeight = true;
    rest = rest.replace(je[0], " ");
  } else {
    // "4x Sandbags", "2 Rower", "1x Dippstation", "Sandbags 4x"
    const lead = rest.match(/^\s*(\d+)\s*[x×]?\s+/i);
    const trail = rest.match(/\s+(\d+)\s*[x×]\s*$/i);
    if (lead) {
      count = parseInt(lead[1], 10);
      rest = rest.replace(lead[0], "");
    } else if (trail) {
      count = parseInt(trail[1], 10);
      rest = rest.replace(trail[0], "");
    }
  }

  // "10 Gummi- und 10 TRX Bänder" -> erste Zahl reicht
  const name = rest.replace(/\s+/g, " ").replace(/^[-–\s]+|[-–\s]+$/g, "").trim() || raw.trim();

  return {
    raw: raw.trim(),
    name,
    ...(count !== undefined && Number.isFinite(count) && count > 0 ? { count } : {}),
    ...(perWeight ? { perWeight } : {}),
    weights,
    kind: detectKind(lower),
  };
};

export const parseInventory = (equipment: string): InventoryItem[] =>
  splitTopLevel(equipment || "").map(parseInventoryItem);

/** Summe aller gleichzeitig nutzbaren Ergometer (Rower, SkiErg, Bike, Skillmill ...). */
export const countErgs = (items: InventoryItem[]): number =>
  items.filter((i) => i.kind === "erg").reduce((sum, i) => sum + (i.count ?? 1), 0);

/**
 * Kapazitaets-Tabelle fuer den Prompt.
 * Beispiel: "- Rower: 2 Stueck -> max. 2 Personen (bzw. 2 Teams) gleichzeitig"
 */
export const formatCapacity = (items: InventoryItem[], participants: number, partner: boolean): string => {
  const unit = partner ? "Teams" : "Personen";
  const groups = partner ? Math.ceil(participants / 2) : participants;
  const lines: string[] = [];
  for (const item of items) {
    if (item.kind === "run") continue;
    if (item.count === undefined) continue;
    const weights = item.weights.length ? ` (${item.weights.join(" / ")})` : "";
    if (item.perWeight && item.weights.length > 1) {
      const total = item.count * item.weights.length;
      const scarce = total < groups;
      const pairs = Math.floor(item.count / 2) * item.weights.length;
      const pairNote = /^(kb|db|kettlebell|dumbbell)/i.test(item.name)
        ? `; DOPPELT (2 gleiche pro Person, z.B. Double DB/KB): nur ${pairs} Personen gleichzeitig`
        : "";
      lines.push(
        `- ${item.name}${weights}: je ${item.count} pro Gewichtsstufe (insgesamt ${total}) -> mit gleicher Last max. ${item.count} ${unit}, gemischt max. ${total} gleichzeitig${pairNote}${scarce ? " (KNAPP: Rotation/Wechsel noetig)" : ""}`
      );
      continue;
    }
    const scarce = item.count < groups;
    lines.push(
      `- ${item.name}${weights}: ${item.count} Stück -> max. ${item.count} ${unit} gleichzeitig${scarce ? " (KNAPP: Rotation/Wechsel noetig)" : ""}`
    );
  }
  const unlimited = items.filter((i) => i.count === undefined && i.kind !== "run").map((i) => i.name);
  if (unlimited.length) lines.push(`- Ohne Stückzahl (ausreichend vorhanden annehmen): ${unlimited.join(", ")}`);
  const runs = items.filter((i) => i.kind === "run").map((i) => i.raw);
  if (runs.length) lines.push(`- Laufen: ${runs.join(", ")} (keine Kapazitätsgrenze)`);
  return lines.join("\n");
};

// ---------------------------------------------------------------------------
// Phantom-Equipment-Pruefung nach der Generierung
// ---------------------------------------------------------------------------

/** Geraete, die oft "erfunden" werden: Erkennung in Uebungsnamen -> noetiger Inventar-Begriff. */
const EQUIPMENT_RULES: { label: string; inExercise: RegExp; inInventory: RegExp }[] = [
  { label: "SkiErg", inExercise: /\bski\s?-?erg\b|\bski\b/i, inInventory: /ski(?!ll)/i },
  { label: "Rower", inExercise: /\brow(er|ing| erg)?\b(?!\s*\()/i, inInventory: /rower|row\s?erg|rudern/i },
  { label: "Bike", inExercise: /\b(bike|cycling|assault|echo)\b/i, inInventory: /bike|cycling|assault|echo/i },
  { label: "Sled", inExercise: /\bsled\b|schlitten/i, inInventory: /sled|schlitten/i },
  { label: "Tyre", inExercise: /\btyre|\btire\b|reifen/i, inInventory: /tyre|tire|reifen/i },
  { label: "Sandbag", inExercise: /sandbag/i, inInventory: /sandbag/i },
  { label: "Wallball", inExercise: /wall\s?ball/i, inInventory: /wall\s?ball/i },
  { label: "Barbell", inExercise: /\b(bb|barbell|langhantel)\b/i, inInventory: /\blh\b|barbell|langhantel/i },
  { label: "Box", inExercise: /\bbox (jump|step)/i, inInventory: /\bbox/i },
  { label: "GHD", inExercise: /\bghd\b/i, inInventory: /ghd/i },
  { label: "Rope Climb", inExercise: /rope climb/i, inInventory: /rope climb|kletterseil/i },
];

/**
 * Liefert Geraete, die in Uebungen vorkommen, aber nicht im Inventar stehen.
 * "Row" in TRX/Upright/Bent-over Rows wird nicht als Rower gewertet.
 */
export const findPhantomEquipment = (exerciseNames: string[], equipment: string): string[] => {
  const found = new Set<string>();
  for (const rawName of exerciseNames) {
    const name = rawName.replace(/\b(trx|upright|bent[- ]over|renegade|inverted|db|kb|ring|banded|band|seated)\s+rows?\b/gi, " ");
    for (const rule of EQUIPMENT_RULES) {
      if (rule.inExercise.test(name) && !rule.inInventory.test(equipment)) found.add(rule.label);
    }
  }
  return [...found];
};

// ---------------------------------------------------------------------------
// Kapazitaets-Pruefung nach der Generierung
// ---------------------------------------------------------------------------

/** Knappe Geraete: Erkennung im Uebungsnamen -> Inventar-Eintrag. */
const SCARCE_RULES: { label: string; inExercise: RegExp; inInventory: RegExp }[] = [
  { label: "Sled Push", inExercise: /sled push|schlitten schieben/i, inInventory: /sled push/i },
  { label: "Sled Pull", inExercise: /sled pull|schlitten ziehen/i, inInventory: /sled pull/i },
  { label: "SkiErg", inExercise: /ski\s?-?erg|\bski\b/i, inInventory: /ski(?!ll)/i },
  { label: "Rower", inExercise: /\brow(er|ing| erg)?\b/i, inInventory: /rower|row\s?erg/i },
  { label: "Bike", inExercise: /\b(bike|cycling)\b/i, inInventory: /bike|cycling/i },
  { label: "Skillmill", inExercise: /skillmill|skill mill/i, inInventory: /skillmill/i },
  { label: "Tyre", inExercise: /\btyre|\btire\b|reifen/i, inInventory: /tyre|reifen/i },
  { label: "Sandbag", inExercise: /sandbag/i, inInventory: /sandbag/i },
  { label: "Dippstation", inExercise: /\bdips?\b/i, inInventory: /dipp/i },
];

/** Begriffe, die zeigen, dass die KI die Knappheit organisatorisch geloest hat. */
// Bewusst NICHT 'wechsel'/'ygig': Partner-Wechsel allein loest die Knappheit nicht
const ROTATION_HINT = /welle|versetzt|gestaffelt|rotation|rotier|rollier|gruppe|station|verteil|heats?|staggered|start alle|zeitversetzt/i;

/**
 * Prueft Blocks, in denen alle gleichzeitig arbeiten (alles ausser "stations"),
 * auf Geraete, von denen es weniger gibt als Personen/Teams.
 * Liefert z.B. ["Sled Push (2 Stück für 7 Teams) in 'AMRAP'"].
 */
export const findCapacityIssues = (
  sections: { title?: string; coachStrategy?: string; athleteStrategy?: string; blocks?: { type: string; label?: string; note?: string; exercises: { name: string; notes?: string; coachNotes?: string }[] }[] }[],
  items: InventoryItem[],
  participants: number,
  partner: boolean
): string[] => {
  const groups = partner ? Math.ceil(participants / 2) : participants;
  const unit = partner ? "Teams" : "Personen";
  const issues: string[] = [];
  for (const sec of sections) {
    if (!sec?.blocks) continue;
    for (const block of sec.blocks) {
      if (block.type === "stations") continue;
      // Cash-out am Ende: Athleten kommen bei "For Time" zeitversetzt an -> keine Gleichzeitigkeit
      if (block.type === "buyin" && /cash/i.test(block.label || "")) continue;
      // Kontext pro Block: Hinweise der Strategie gelten nur, wenn der Abschnitt nur diesen einen Block hat
      const single = sec.blocks.length === 1;
      const context = [single ? sec.coachStrategy : "", single ? sec.athleteStrategy : "", block.note, block.label, ...block.exercises.flatMap((e) => [e.notes, e.coachNotes])]
        .filter(Boolean)
        .join(" ");
      if (ROTATION_HINT.test(context)) continue;
      // Kleingeraete mit Gewichtsstufen (KB, DB, Wallball): Gesamtzahl reicht nicht fuer alle gleichzeitig
      for (const [label, exRe, invRe] of [
        ["KB", /\b(kb|kettlebell)/i, /^(kb|kettlebell)/i],
        ["DB", /\b(db|dumbbell)/i, /^(db|dumbbell)/i],
        ["Wallballs", /wall\s?ball/i, /wall\s?ball/i],
        ["Plates", /\bplates?\b|scheibe/i, /^plates?|scheibe/i],
      ] as const) {
        if (!block.exercises.some((e) => exRe.test(e.name))) continue;
        const item = items.find((i) => invRe.test(i.name) && i.count !== undefined);
        if (!item || item.count === undefined) continue;
        const total = item.perWeight ? item.count * Math.max(1, item.weights.length) : item.count;
        if (total < groups) {
          issues.push(`${label} (insgesamt ${total} für ${groups} ${unit}) im Block "${block.label || block.type}" von "${sec.title || "Workout"}"`);
        }
      }
      // Double DB/KB: pro Person 2 gleiche Gewichte -> Paare zaehlen
      for (const [label, re] of [["Double DB", /\b(db|dumbbell)/i], ["Double KB", /\b(kb|kettlebell)/i]] as const) {
        const doubles = block.exercises.filter((e) => /\b(double|dual|2x|zwei)\b/i.test(e.name) && re.test(e.name));
        if (doubles.length === 0) continue;
        const item = items.find((i) => i.perWeight && re.test(i.name) && i.count !== undefined);
        if (!item || item.count === undefined) continue;
        const pairs = Math.floor(item.count / 2) * Math.max(1, item.weights.length);
        const people = partner ? groups : participants;
        if (pairs < people) {
          issues.push(`${label} ("${doubles[0].name}": nur ${pairs} Paare für ${people} ${unit}) im Block "${block.label || block.type}" von "${sec.title || "Workout"}"`);
        }
      }
      for (const rule of SCARCE_RULES) {
        if (!block.exercises.some((e) => rule.inExercise.test(e.name.replace(/\b(trx|upright|bent[- ]over|renegade|inverted|db|kb|ring|banded|seated)\s+rows?\b/gi, " ")))) continue;
        const item = items.find((i) => rule.inInventory.test(i.raw));
        if (!item || item.count === undefined) continue;
        if (item.count < groups) {
          issues.push(`${rule.label} (${item.count} Stück für ${groups} ${unit}) im Block "${block.label || block.type}" von "${sec.title || "Workout"}"`);
        }
      }
    }
  }
  return issues;
};
