// Ported from pantrypal_premium 6d1214c: services/web-ui/src/components/onboarding/TourTooltip.tsx, without the
// language picker. The dietary picker came back with the meal planner (catch-up Task 12).
import React, { useEffect, useState } from 'react';
import { getCookingPreferences, updateCookingPreferences } from '../../api';
import { ALLERGEN_CHOICES, DIET_CHOICES } from '../../utils/cookingOptions';
import { stepsForWidth } from './tourSteps';
import { useTheme } from '../../context/ThemeContext';
import { getColors } from '../../colors';

const TOOLTIP_WIDTH = 280;
const TOOLTIP_WIDTH_ASK = 340;
const TOOLTIP_HEIGHT = 200;
const GAP = 14;

interface Props {
  step: number;
  total: number;
  spotRect: { top: number; left: number; width: number; height: number };
  onNext: () => void;
  onPrev: () => void;
  onGoTo: (i: number) => void;
  onEnd: () => void;
}

export default function TourTooltip({ step, total, spotRect, onNext, onPrev, onGoTo, onEnd }: Props) {
  const { isDark, highContrast } = useTheme();
  const colors = getColors(isDark, highContrast);
  const s = stepsForWidth(window.innerWidth)[step];
  const width = s?.ask === 'diet' ? TOOLTIP_WIDTH_ASK : TOOLTIP_WIDTH;
  const { top: sTop, left: sLeft, width: sW, height: sH } = spotRect;

  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const TOOLTIP_W = width;

  let top: number, left: number;
  switch (s.place) {
    case 'below':
      top  = sTop + sH + GAP;
      left = sLeft + sW / 2 - TOOLTIP_W / 2;
      break;
    case 'above':
      top  = sTop - TOOLTIP_HEIGHT - GAP;
      left = sLeft + sW / 2 - TOOLTIP_W / 2;
      break;
    case 'left':
      top  = sTop + sH / 2 - TOOLTIP_HEIGHT / 2;
      left = sLeft - TOOLTIP_W - GAP;
      break;
    case 'right':
    default:
      top  = sTop + sH / 2 - TOOLTIP_HEIGHT / 2;
      left = sLeft + sW + GAP;
      break;
  }

  if (s.centered) {                    // no target: middle of the screen, no arrow
    top  = vh / 2 - TOOLTIP_HEIGHT / 2;
    left = vw / 2 - TOOLTIP_W / 2;
  }

  left = Math.max(12, Math.min(left, vw - TOOLTIP_W - 12));
  top  = Math.max(12, Math.min(top,  vh - TOOLTIP_HEIGHT - 12));

  const isFirst = step === 0;
  const isLast  = step === total - 1;

  const arrowBase: React.CSSProperties = {
    position: 'absolute',
    width: '10px',
    height: '10px',
    background: colors.card,
    transform: 'rotate(45deg)',
  };

  const arrowStyles: Record<string, React.CSSProperties> = {
    top:    { top: '-6px',    left: 'calc(50% - 5px)', borderTop: `1px solid ${colors.border}`,    borderLeft: `1px solid ${colors.border}` },
    bottom: { bottom: '-6px', left: 'calc(50% - 5px)', borderBottom: `1px solid ${colors.border}`, borderRight: `1px solid ${colors.border}` },
    left:   { left: '-6px',   top: 'calc(50% - 5px)',  borderBottom: `1px solid ${colors.border}`, borderLeft: `1px solid ${colors.border}` },
    right:  { right: '-6px',  top: 'calc(50% - 5px)',  borderTop: `1px solid ${colors.border}`,    borderRight: `1px solid ${colors.border}` },
  };

  return (
    <div style={{
      position: 'fixed',
      top,
      left,
      width: TOOLTIP_W,
      background: colors.card,
      border: `1px solid ${colors.border}`,
      borderRadius: '18px',
      padding: '20px 22px',
      pointerEvents: 'auto',
      zIndex: 1001,
      transition: 'top 0.3s cubic-bezier(.4,0,.2,1), left 0.3s cubic-bezier(.4,0,.2,1)',
      boxShadow: '0 16px 48px rgba(0,0,0,0.35)',
    }}>
      {/* Arrow */}
      {!s.centered && <div style={{ ...arrowBase, ...arrowStyles[s.arrow] }} />}

      {/* Step label */}
      <div style={{ fontSize: '12px', fontWeight: 700, letterSpacing: '0.9px', color: colors.primary, marginBottom: '6px' }}>
        {step + 1} / {total} — {s.label}
      </div>

      {/* Title */}
      <div style={{ fontSize: '16px', fontWeight: 700, color: colors.textPrimary, marginBottom: '7px', lineHeight: 1.25 }}>
        {s.title}
      </div>

      {/* Body */}
      <div style={{ fontSize: '12px', color: colors.textSecondary, lineHeight: 1.65, marginBottom: '16px' }}>
        {s.body}
      </div>

      {s.ask === 'diet' && <DietPicker colors={colors} />}

      {/* Footer */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        {/* Pip dots */}
        <div style={{ display: 'flex', gap: '5px', alignItems: 'center' }}>
          {Array.from({ length: total }).map((_, i) => (
            <button
              type="button"
              key={i}
              onClick={() => onGoTo(i)}
              aria-label={`Step ${i + 1} of ${total}`}
              aria-current={i === step ? 'step' : undefined}
              style={{
                border: 0,
                padding: 0,
                width: i === step ? '14px' : '5px',
                height: '5px',
                borderRadius: '50px',
                background: i === step ? colors.primary : colors.border,
                cursor: 'pointer',
                transition: 'color 0.2s var(--ease-out), background-color 0.2s var(--ease-out), border-color 0.2s var(--ease-out), box-shadow 0.2s var(--ease-out), opacity 0.2s var(--ease-out), transform 0.2s var(--ease-out)',
              }}
            />
          ))}
        </div>

        {/* Buttons */}
        <div style={{ display: 'flex', gap: '5px' }}>
          <button onClick={onEnd} style={{ padding: '6px 11px', borderRadius: '8px', border: `1px solid ${colors.border}`, background: colors.card, fontSize: '12px', fontWeight: 700, color: colors.textSecondary, cursor: 'pointer' }}>
            Skip
          </button>
          {!isFirst && (
            <button onClick={onPrev} aria-label="Previous" style={{ padding: '6px 11px', borderRadius: '8px', border: `1px solid ${colors.border}`, background: colors.card, fontSize: '12px', fontWeight: 700, color: colors.textSecondary, cursor: 'pointer' }}>
              ←
            </button>
          )}
          <button onClick={onNext} style={{ padding: '6px 14px', borderRadius: '8px', border: 'none', background: colors.primary, color: colors.onPrimary, fontSize: '12px', fontWeight: 700, cursor: 'pointer' }}>
            {isLast ? "Let's go" : "Next →"}
          </button>
        </div>
      </div>
    </div>
  );
}



/**
 * The allergies-and-diet ask (hosted's, with the options the planner can check). Saves on every tap rather than behind
 * a button: the step is skippable, and a selection that vanished because someone pressed Skip would be worse than no
 * question. Loads what is set first, so replaying the tour shows it.
 */
function DietPicker({ colors }: { colors: ReturnType<typeof getColors> }) {
  const [dietary, setDietary] = useState<string[]>([]);
  const [allergens, setAllergens] = useState<string[]>([]);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    getCookingPreferences()
      .then((p) => { setDietary(p.dietary || []); setAllergens(p.allergens || []); })
      .catch(() => { /* first run, or offline: an empty slate is right */ })
      .finally(() => setReady(true));
  }, []);

  const toggle = (list: string[], set: (v: string[]) => void, key: 'dietary' | 'allergens', value: string) => {
    const next = list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
    set(next);
    // Fire and forget: a failed save is fixable in Settings and must not block the tour.
    updateCookingPreferences({ [key]: next }).catch(() => {});
  };

  const row = (label: string, options: [string, string][], selected: string[], set: (v: string[]) => void, key: 'dietary' | 'allergens') => (
    <div role="group" aria-label={label} style={{ marginBottom: '10px' }}>
      <div style={{ fontSize: '12px', fontWeight: 700, color: colors.textSecondary, marginBottom: '6px' }}>{label}</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
        {options.map(([value, text]) => {
          const on = selected.includes(value);
          return (
            <button key={value} type="button" aria-pressed={on} onClick={() => toggle(selected, set, key, value)}
              style={{ minHeight: 32, padding: '5px 9px', borderRadius: '999px', cursor: 'pointer', border: `1px solid ${on ? colors.primary : colors.border}`,
                background: on ? colors.primary : 'transparent', color: on ? colors.onPrimary : colors.textSecondary, fontSize: '12px', fontWeight: 600, fontFamily: 'inherit' }}>
              {text}
            </button>
          );
        })}
      </div>
    </div>
  );

  if (!ready) return null;
  return (
    <div style={{ marginBottom: '14px' }}>
      {row('Allergies', ALLERGEN_CHOICES, allergens, setAllergens, 'allergens')}
      {row('Diet', DIET_CHOICES, dietary, setDietary, 'dietary')}
    </div>
  );
}
