import { useEffect, useRef, useState } from 'react';
import { getColors } from '../../colors';
import { updateRecipeNotes } from '../../api';
import * as format from '../../utils/format';
import type { Recipe } from './types';

const stepText = (step: string | Record<string, unknown>) =>
  typeof step === 'string' ? step : String(step.text || step.instruction || '');

/** The method, read like a cookbook: a large step number, then the step. */
export function RecipeMethod({ recipe, colors }: { recipe: Recipe; colors: ReturnType<typeof getColors> }) {
  const steps = (recipe.instructions || []).map(stepText).filter(Boolean);
  if (!steps.length) return null;
  const total = recipe.total_time || 0;
  return (
    <section aria-labelledby="pp-rd-method-h">
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12, marginBottom: 8 }}>
        <h2 id="pp-rd-method-h" style={{ margin: 0, fontSize: 22, fontWeight: 700, color: colors.textPrimary }}>Method</h2>
        <span style={{ fontSize: 13, color: colors.textTertiary, fontVariantNumeric: 'tabular-nums' }}>
          {((steps.length) === 1 ? `${steps.length} step` : `${steps.length} steps`)}{total > 0 && <> · {((total) === 1 ? `${total} min` : `${total} min`)}</>}
        </span>
      </div>
      <ol style={{ listStyle: 'none', margin: 0, padding: 0 }}>
        {steps.map((s, i) => (
          <li key={i} className="pp-rd-step" style={{ borderTop: `1px solid ${colors.border}` }}>
            <span aria-hidden="true" style={{ fontSize: 22, fontWeight: 700, color: colors.primary, fontVariantNumeric: 'tabular-nums' }}>{String(i + 1).padStart(2, '0')}</span>
            <p translate="no" style={{ margin: 0, lineHeight: 1.6, color: colors.textPrimary, textWrap: 'pretty' }}>
              <span className="sr-only">{format.number(i + 1)}. </span>{s}
            </p>
          </li>
        ))}
      </ol>
    </section>
  );
}

export const NOTES_SAVE_DELAY_MS = 800;

/**
 * Your notes save as you type (2026-12-03): a moment after typing stops, and once more on leaving the page if a
 * change is still waiting. The line under the box says Saving / Saved, or that it failed and how to retry.
 */
export function RecipeNotes({ recipe, colors }: { recipe: Recipe; colors: ReturnType<typeof getColors> }) {
  const [notes, setNotes] = useState(recipe.notes || '');
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'failed'>('idle');
  const saved = useRef(recipe.notes || '');
  const pending = useRef<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const id = recipe.id;

  const save = async (value: string) => {
    pending.current = null;
    if (value === saved.current) return;
    setState('saving');
    try { await updateRecipeNotes(id, value); saved.current = value; setState('saved'); }
    catch { setState('failed'); }
  };

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
    if (pending.current !== null && pending.current !== saved.current) updateRecipeNotes(id, pending.current).catch(() => {});
  }, [id]);

  const onChange = (value: string) => {
    setNotes(value);
    pending.current = value;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => { void save(value); }, NOTES_SAVE_DELAY_MS);
  };

  const line = state === 'saving' ? "Saving..." : state === 'saved' ? "Saved" : state === 'failed' ? "Your notes didn't save. Check your connection, then type again to retry." : '';
  return (
    <section style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: 20, borderRadius: 16, background: colors.card, border: `1px solid ${colors.border}` }}>
      <label htmlFor="pp-rd-notes" style={{ fontSize: 16, fontWeight: 600, color: colors.textPrimary }}>Your notes</label>
      <textarea id="pp-rd-notes" value={notes} onChange={e => onChange(e.target.value)} placeholder="What you'd change next time"
        style={{ minHeight: 88, resize: 'vertical', boxSizing: 'border-box', width: '100%', padding: 12, borderRadius: 10, background: colors.background, border: `1px solid ${colors.border}`, color: colors.textPrimary, fontSize: 16, lineHeight: 1.5 }} />
      <span role="status" aria-live="polite" style={{ minHeight: 18, fontSize: 13, color: state === 'failed' ? colors.expiredText : colors.textTertiary }}>{line}</span>
    </section>
  );
}
