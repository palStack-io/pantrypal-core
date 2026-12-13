import { Fragment, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { DialogLayer, DialogTitle } from '../ui/DialogLayer';
import { X, Timer, Square, Play, Check, ChevronLeft, ChevronRight, Sun } from 'lucide-react';
import { getColors, getFreshness } from '../../colors';
import { useTheme } from '../../context/ThemeContext';
import { cookRecipeWithInventory } from '../../api';
import * as format from '../../utils/format';
import type { Recipe } from './types';
import type { IngredientRow } from './recipeDetailModel';
import { findTimes, stepUses, readyAt, clock, stepText, timerLabel, type StepTime } from './cookModel';
import { useCookTimers, useWakeLock } from './useCookTimers';
import './cook.css';

const FINISH_NAMES = 5;
const CLOCK_TIME: Intl.DateTimeFormatOptions = { hour: 'numeric', minute: '2-digit' }; // i18n-ignore: format options, not copy

/**
 * Cooking mode (2026-12-08, the pick: option B). The whole screen: on a wide screen the ingredients and the method
 * sit in a column on the left (done steps ticked, the current one lifted, any step one tap away) and the step you are
 * on is large on the right. A time in a step is a timer you tap; running timers stay in the top bar on every step,
 * and "Ready around" follows them. Narrow screens get option A: one step, big, the ones either side faded. The last
 * step has one "Done cooking" button, with "Take what I used out of the pantry" ticked when the pantry has any of it.
 */
export function CookModal({ recipe, rows, colors, onClose, onDone, servings }: {
  recipe: Recipe;
  rows: IngredientRow[];
  colors: ReturnType<typeof getColors>;
  onClose: () => void;
  /** note: a warning, when something could not be taken out of the pantry; taken: the names of what did come out. */
  onDone: (note?: string, taken?: string[]) => void;
  /** The servings the page was scaled to: what was actually cooked. */
  servings?: number;
}) {
  const { isDark } = useTheme();
  const fresh = getFreshness(isDark);
  const [step, setStep] = useState(0);
  const [showSteps, setShowSteps] = useState(false);
  const [marking, setMarking] = useState(false);
  const [error, setError] = useState(false);
  const { timers, now, start, stop, left } = useCookTimers();
  const awake = useWakeLock();

  const steps = useMemo(() => (recipe.instructions || []).map(s => stepText(s as string | Record<string, unknown>)), [recipe.instructions]);
  const times = useMemo(() => steps.map(findTimes), [steps]);
  const uses = useMemo(() => steps.map(s => stepUses(s, rows)), [steps, rows]);
  const total = steps.length;
  const last = Math.max(0, total - 1);
  const isLast = step >= last;

  // Ingredients a finished step used are crossed off the list.
  const usedUp = useMemo(() => new Set(uses.slice(0, step).flat()), [uses, step]);

  // What "Take what I used out" will touch: the rows matched to a pantry item. A recipe never matched against the
  // pantry still offers it (the server matches when cooked), without a list we cannot vouch for.
  const neverMatched = rows.length > 0 && rows.every(r => r.status === 'unknown');
  // Only what matched outright is taken out (the server leaves a partial or substitute match alone).
  // An expired item that matched outright shows as "check" on the page, but cooking with it still uses it up.
  const inPantry = rows.filter(r => r.pantryItem && (r.status === 'have' || (r.status === 'check' && r.expiry === 'expired')));
  const canReduce = neverMatched || inPantry.length > 0;
  const [reduce, setReduce] = useState(canReduce);

  const running: Record<number, number> = {};
  for (const tm of timers) if (!tm.done) running[tm.step] = Math.max(running[tm.step] ?? 0, left(tm));
  const ready = readyAt(new Date(now), step, times.map(ts => ts.reduce((a, b) => a + b.seconds, 0)), running);

  const go = (n: number) => { setStep(Math.max(0, Math.min(last, n))); setShowSteps(false); setError(false); };

  const finish = async () => {
    setMarking(true);
    setError(false);
    try {
      const result = await cookRecipeWithInventory(recipe.id, canReduce && reduce, servings);
      const taken = (result?.deducted ?? []).map((d: { name?: string | null }) => d.name).filter(Boolean) as string[];
      onDone(result?.pantry_unreachable ? "The pantry couldn't be reached, so nothing was taken out."
        : result?.failed && !(result?.deducted ?? []).length ? "Nothing could be taken out of the pantry."
        : result?.failed ? "Some items couldn't be taken out of the pantry." : undefined, taken);
    } catch (err) {
      console.error('Cook failed:', err);
      setMarking(false);
      setError(true);
    }
  };

  // Arrow keys (and Space away from a button) move between steps. Listened for on the window: when a step changes,
  // the button that had focus can leave the page, and focus falls back to the body, outside this dialog's tree.
  const keyNav = useRef<(e: globalThis.KeyboardEvent) => void>(() => {});
  keyNav.current = (e) => {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
    const el = e.target as HTMLElement | null;
    const tag = el?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (e.key === 'ArrowRight' || (e.key === ' ' && tag !== 'BUTTON')) { e.preventDefault(); if (!isLast) go(step + 1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); go(step - 1); }
  };
  useEffect(() => {
    const h = (e: globalThis.KeyboardEvent) => keyNav.current(e);
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);

  const timerFor = (i: number, k: number) => timers.find(tm => tm.id === `${i}-${k}`);

  // The step's words, with each written time turned into a timer button.
  const renderStep = (i: number): ReactNode => {
    const text = steps[i] || '';
    const ts = times[i] || [];
    if (!ts.length) return text;
    const out: ReactNode[] = [];
    let at = 0;
    ts.forEach((tm: StepTime, k: number) => {
      out.push(<Fragment key={`t${k}`}>{text.slice(at, tm.start)}</Fragment>);
      const on = timerFor(i, k);
      const label = timerLabel(text) || `Step ${i + 1}`;
      out.push(
        <button key={`b${k}`} type="button" className="ck-tbtn" aria-pressed={!!on}
          aria-label={on ? (on.done ? `Timer done. Dismiss it` : `Timer running, ${clock(left(on))} left. Stop it`) : `Start a timer for ${tm.text}`}
          onClick={() => (on ? stop(on.id) : start(i, k, label, tm.seconds))}>
          {on ? <Timer size={18} aria-hidden="true" /> : <Play size={16} aria-hidden="true" fill="currentColor" />}
          <span style={{ fontVariantNumeric: 'tabular-nums' }}>{on ? clock(left(on)) : tm.text}</span>
        </button>,
      );
      at = tm.end;
    });
    out.push(<Fragment key="end">{text.slice(at)}</Fragment>);
    return out;
  };

  const chip = (r: IngredientRow, used = false) => (
    <li key={r.key} className={`ck-chip${used ? ' is-used' : ''}`}>
      {!used && r.status === 'have' && <span className="ck-dot" aria-hidden="true" />}
      <span translate="no">{[r.amount, r.name].filter(Boolean).join(' ')}</span>
    </li>
  );

  const readyLine = ready && (
    <span className="ck-ready">{"Ready around"} <b>{format.date(ready, CLOCK_TIME)}</b></span>
  );

  const awakeLine = awake && (
    <span className="ck-ready ck-awake"><Sun size={14} aria-hidden="true" /> Screen stays on</span>
  );

  const finishNames = inPantry.map(r => r.pantryItem as string);
  const shownNames = finishNames.length > FINISH_NAMES
    ? `${finishNames.slice(0, FINISH_NAMES).join(', ')} and ${finishNames.length - FINISH_NAMES} more`
    : format.list(finishNames);

  const vars = {
    '--ck-bg': colors.background, '--ck-card': colors.card, '--ck-chip': colors.cardHover, '--ck-border': colors.border,
    '--ck-text': colors.textPrimary, '--ck-muted': colors.textSecondary, '--ck-faint': colors.textTertiary,
    '--ck-accent': colors.primary, '--ck-on-accent': colors.onPrimary, '--ck-accent-bg': colors.accentBg,
    '--ck-accent-line': colors.warningBg, '--ck-accent-text': colors.warningText,
    '--ck-ink': colors.textPrimary, '--ck-on-ink': colors.background,
    '--ck-good': colors.goodText, '--ck-good-bg': fresh.fresh.bg, '--ck-danger': colors.expiredText,
  } as CSSProperties;

  const stepNow = Math.min(step, last);

  return (
    <DialogLayer
      onClose={onClose}
      closeOnOutsideClick={false}
      testId="cook-mode"
      overlayStyle={{ position: 'fixed', inset: 0, zIndex: 200, background: colors.background }}
      style={{ position: 'fixed', inset: 0, outline: 'none' }}
    >
      <div className="ck" style={vars}>
        <div className="ck-bar">
          <button type="button" className="ck-close" onClick={onClose} aria-label="Stop cooking"><X size={20} /></button>
          <DialogTitle as="h2" className="ck-name" translate="no">{recipe.name}</DialogTitle>
          {timers.length > 0 && (
            <div className="ck-timers" role="timer" aria-live="off">
              {timers.map(tm => (
                <span key={tm.id} className={`ck-timer${tm.done ? ' is-done' : ''}`}>
                  {tm.done ? <Check size={16} aria-hidden="true" /> : <Timer size={16} aria-hidden="true" />}
                  <span>{tm.done ? `${tm.label} done` : `${tm.label} ${clock(left(tm))}`}</span>
                  <button type="button" onClick={() => stop(tm.id)} aria-label={tm.done ? `Dismiss the ${tm.label} timer` : `Stop the ${tm.label} timer`}>
                    {tm.done ? <X size={14} /> : <Square size={12} fill="currentColor" />}
                  </button>
                </span>
              ))}
            </div>
          )}
          {awakeLine}
          {readyLine}
          <button type="button" className="ck-count" aria-expanded={showSteps} onClick={() => setShowSteps(s => !s)}
            aria-label={total ? `Step ${stepNow + 1} of ${total}. ${showSteps ? 'Hide' : 'Show'} all steps` : 'No steps'}>
            {format.number(total ? stepNow + 1 : 0)} / {format.number(total)}
          </button>
        </div>
        <div className="ck-progress" role="progressbar" aria-valuemin={0} aria-valuemax={Math.max(1, total)} aria-valuenow={total ? stepNow + 1 : 0}
          aria-label={total ? `Step ${stepNow + 1} of ${total}` : 'No steps'}>
          <span style={{ width: `${total ? ((stepNow + 1) / total) * 100 : 0}%` }} />
        </div>
        {(ready || awake) && (
          <div className="ck-sub">
            {awakeLine}
            {readyLine}
          </div>
        )}

        <div className={`ck-body${showSteps ? ' show-steps' : ''}`}>
          <aside className="ck-side" aria-label="Ingredients and steps">
            {rows.length > 0 && (
              <section>
                <h3 className="ck-h">What you need</h3>
                <ul className="ck-need">{rows.map((r, i) => chip(r, usedUp.has(i)))}</ul>
              </section>
            )}
            <section>
              <h3 className="ck-h">Method</h3>
              <ol className="ck-method">
                {steps.map((s, i) => (
                  <li key={i}>
                    <button type="button" className={`ck-mstep${i < stepNow ? ' is-done' : ''}${i === stepNow ? ' is-now' : ''}`}
                      aria-current={i === stepNow ? 'step' : undefined} onClick={() => go(i)}>
                      <span className="ck-num" aria-hidden="true">{i < stepNow ? <Check size={14} /> : format.number(i + 1)}</span>
                      <span className="ck-mtext" translate="no">{s}</span>
                    </button>
                  </li>
                ))}
              </ol>
            </section>
          </aside>

          <div className="ck-main">
            {/* One live region that stays, so each step change is read out once. */}
            <p className="sr-only" aria-live="polite">{total ? `Step ${stepNow + 1} of ${total}` : ''}</p>
            <div key={stepNow} className="ck-stage ck-step-in">
              {stepNow > 0 && <p className="ck-fade" translate="no" aria-hidden="true">{steps[stepNow - 1]}</p>}
              {total > 0 && <p className="ck-stepno">{`Step ${stepNow + 1} of ${total}`}</p>}
              <p className="ck-text" translate="no">{total ? renderStep(stepNow) : "This recipe has no steps yet."}</p>
              {uses[stepNow]?.length > 0 && (
                <ul className="ck-uses ck-need" aria-label="Uses">
                  <li className="ck-uses-label" aria-hidden="true">Uses</li>
                  {uses[stepNow].map(i => chip(rows[i]))}
                </ul>
              )}
              {!isLast && steps[stepNow + 1] && <p className="ck-fade is-next" translate="no" aria-hidden="true">{steps[stepNow + 1]}</p>}
              {isLast && canReduce && (
                <label className="ck-finish">
                  <input type="checkbox" checked={reduce} onChange={e => setReduce(e.target.checked)} />
                  <span>
                    {"Take what I used out of the pantry"}
                    {finishNames.length > 0 && <small translate="no">{shownNames}</small>}
                  </span>
                </label>
              )}
              {error && <p className="ck-error" role="alert">We couldn't record that. Mind trying again?</p>}
            </div>
            <div className="ck-nav">
              <button type="button" className="ck-btn ck-back" onClick={() => go(step - 1)} disabled={stepNow === 0} aria-label="Back">
                <ChevronLeft size={20} aria-hidden="true" /><span className="ck-back-label">Back</span>
              </button>
              {!isLast ? (
                <button type="button" className="ck-btn ck-next" onClick={() => go(step + 1)}>
                  {"Next step"} <ChevronRight size={20} aria-hidden="true" />
                </button>
              ) : (
                <button type="button" className="ck-btn ck-next" onClick={finish} disabled={marking}>
                  {marking ? "Saving…" : "Done cooking"}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

    </DialogLayer>
  );
}
