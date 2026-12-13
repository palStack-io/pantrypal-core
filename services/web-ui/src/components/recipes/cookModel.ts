import type { IngredientRow } from './recipeDetailModel';

/**
 * Cooking mode's rules (2026-12-08, the pick: option B). Pure, so they are tested without a DOM.
 *
 * - findTimes:  a time written in a step ("about 4 minutes", "30 seconds", "1-2 hours") becomes a timer.
 *               A range uses its low end: checking early is safer than burning.
 * - stepUses:   which of the recipe's ingredients a step names, by a word of the ingredient's name.
 * - readyAt:    "Ready around": the times still ahead (a running timer counts what is left), plus a
 *               minute for each step with no time. Null when no step ahead has a time: we do not invent one.
 */

export interface StepTime {
  /** Where the words sit in the step text, so they can be turned into a button. */
  start: number;
  end: number;
  /** The words as written, e.g. "about 4 minutes". */
  text: string;
  seconds: number;
}

const UNIT: Record<string, number> = {
  sec: 1, secs: 1, second: 1, seconds: 1, segundo: 1, segundos: 1,
  min: 60, mins: 60, minute: 60, minutes: 60, minuto: 60, minutos: 60,
  hr: 3600, hrs: 3600, hour: 3600, hours: 3600, hora: 3600, horas: 3600,
};

// "about 4 minutes", "4-5 min", "4 to 5 minutes", "1 1/2 hours", "1.5 hours", "unos 10 minutos"
const NUM = String.raw`\d+(?:[.,]\d+)?(?:\s+\d\/\d)?|\d\/\d`;
const TIME_RE = new RegExp(
  String.raw`(?:\b(?:about|around|approximately|roughly|for|unos|unas|durante)\s+)?` +
  String.raw`(${NUM})(?:\s*(?:-|–|to|a)\s*(?:${NUM}))?\s*` +
  String.raw`(seconds?|secs?|minutes?|mins?|hours?|hrs?|segundos?|minutos?|horas?)\b`,
  'gi',
);

function toNumber(raw: string): number {
  const s = raw.trim().replace(',', '.');
  const parts = s.split(/\s+/);
  let total = 0;
  for (const p of parts) {
    if (p.includes('/')) { const [a, b] = p.split('/').map(Number); if (b) total += a / b; }
    else total += Number(p);
  }
  return total;
}

export function findTimes(text: string): StepTime[] {
  const out: StepTime[] = [];
  if (!text) return out;
  TIME_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = TIME_RE.exec(text))) {
    const unit = UNIT[m[2].toLowerCase()];
    const n = toNumber(m[1]);
    const seconds = Math.round(n * unit);
    if (!unit || !seconds || seconds > 24 * 3600) continue;
    // Skip the leading "for " when we keep the words: "for 30 seconds" reads better as a button "30 seconds".
    const lead = /^for\s+/i.exec(m[0]);
    const start = m.index + (lead ? lead[0].length : 0);
    out.push({ start, end: m.index + m[0].length, text: text.slice(start, m.index + m[0].length), seconds });
  }
  return out;
}

const SKIP_WORDS = new Set([
  'fresh', 'large', 'small', 'medium', 'chopped', 'sliced', 'diced', 'minced', 'ground', 'whole', 'boneless',
  'skinless', 'cup', 'cups', 'tbsp', 'tsp', 'and', 'the', 'for', 'with', 'into', 'pieces', 'piece', 'can',
  'of', 'or', 'to', 'taste', 'optional', 'finely', 'thinly', 'cut', 'raw', 'dried', 'frozen', 'grated',
]);

function words(s: string): string[] {
  return s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').split(/[^a-z]+/).filter(Boolean);
}

/** A word and its simple plural or singular, so "carrots" in a step finds "carrot". */
function forms(w: string): string[] {
  if (w.endsWith('ies')) return [w, w.slice(0, -3) + 'y'];
  if (w.endsWith('es')) return [w, w.slice(0, -2), w.slice(0, -1)];
  if (w.endsWith('s')) return [w, w.slice(0, -1)];
  return [w, w + 's', w + 'es'];
}

/** Indexes into `rows` of the ingredients this step names. */
export function stepUses(step: string, rows: Pick<IngredientRow, 'name'>[]): number[] {
  const inStep = new Set(words(step));
  const out: number[] = [];
  rows.forEach((r, i) => {
    const keys = words(r.name).filter(w => w.length >= 3 && !SKIP_WORDS.has(w));
    if (keys.some(k => forms(k).some(f => inStep.has(f)))) out.push(i);
  });
  return out;
}

export const UNTIMED_STEP_SECONDS = 60;

/**
 * When the meal is ready, as a Date, or null. `stepSeconds[i]` is step i's written time (0 when none);
 * `running` maps a step to the seconds left on its running timer, which replace that step's written time.
 */
export function readyAt(now: Date, current: number, stepSeconds: number[], running: Record<number, number> = {}): Date | null {
  let total = 0;
  let anyTime = false;
  for (let i = current; i < stepSeconds.length; i++) {
    if (i in running) { total += running[i]; anyTime = true; continue; }
    if (stepSeconds[i] > 0) { total += stepSeconds[i]; anyTime = true; }
    else total += UNTIMED_STEP_SECONDS;
  }
  // A timer still running on a step already left behind counts too.
  for (const [k, left] of Object.entries(running)) {
    if (Number(k) < current) { total = Math.max(total, left); anyTime = true; }
  }
  return anyTime ? new Date(now.getTime() + total * 1000) : null;
}

/** "3:12" / "1:04:30" for a timer's time left. */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  const mm = h ? String(m).padStart(2, '0') : String(m);
  return `${h ? `${h}:` : ''}${mm}:${String(r).padStart(2, '0')}`;
}

/** The step text as plain text, whatever shape the recipe stored it in. */
export function stepText(s: string | Record<string, unknown> | undefined): string {
  if (!s) return '';
  return typeof s === 'string' ? s : String(s.text || s.instruction || '');
}

/** A short name for a timer chip in the top bar: the step's first verb-ish word ("Sear"), else "Step 3". */
export function timerLabel(step: string): string | null {
  const first = step.trim().split(/\s+/)[0]?.replace(/[^\p{L}]/gu, '');
  return first && first.length >= 3 && first.length <= 12 ? first : null;
}
