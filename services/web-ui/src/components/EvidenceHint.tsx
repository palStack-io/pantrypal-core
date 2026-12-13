import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { CLAIMS } from '../evidence/claims';
import { getColors, spacing } from '../colors';
import { useTheme } from '../context/ThemeContext';

const seenKey = (id: string) => `pp-evidence-seen:${id}`;
const wasSeen = (id: string) => { try { return localStorage.getItem(seenKey(id)) === '1'; } catch { return false; } };
const markSeen = (id: string) => { try { localStorage.setItem(seenKey(id), '1'); } catch { /* private mode: it just stays open */ } };

/**
 * "Why this works" (PANTRYPAL_ROADMAP 5a, research wave 3): one graded claim, in its approved words, beside the thing it
 * explains. At most one per screen (the page decides which). Open the first time, folded after that (remembered in this
 * browser only); a native <details>, so it opens and closes without script or motion. Renders nothing for an unknown id.
 */
/** The published finding behind each claim, in plain words (Core is English only). */
export const EVIDENCE_TEXT: Record<string, { text: string; limits: string }> = {
  "tracking": {
    "text": "In a year-long trial with 230 families in Norway, simply keeping track of food that went to waste helped households waste less, in both groups, including the one that only tracked.",
    "limits": "self-reported waste, one country"
  }
};

export function EvidenceHint({ claim }: { claim: string }) {
  const { isDark, highContrast } = useTheme();
  const colors = getColors(isDark, highContrast);
  const c = CLAIMS[claim];
  const [open, setOpen] = useState(() => !wasSeen(claim));
  if (!c) return null;
  return (
    <details open={open} onToggle={(e) => { markSeen(claim); setOpen((e.currentTarget as HTMLDetailsElement).open); }} data-testid={`evidence-${claim}`}
      style={{ background: colors.background, border: `1px solid ${colors.border}`, borderRadius: '16px', padding: `${spacing.sm} ${spacing.md}` }}>
      {/* A lucide chevron in place of the browser's own triangle (design pass 2026-12-03); the class hides the marker. */}
      <summary className="pp-summary" style={{ fontSize: '14px', fontWeight: 700, color: colors.primary, cursor: 'pointer', minHeight: '44px', listStyle: 'none', display: 'flex', alignItems: 'center', gap: '6px' }}>
        {"Why this works"}
        <ChevronDown size={16} aria-hidden="true" style={{ transform: open ? 'rotate(180deg)' : 'none', transition: 'transform var(--mk-fast, 150ms) var(--mk-ease-out, cubic-bezier(0.23, 1, 0.32, 1))' }} />
      </summary>
      <p style={{ margin: `${spacing.xs} 0 0`, fontSize: '14px', lineHeight: 1.55, color: colors.textPrimary }}>{EVIDENCE_TEXT[c.id]?.text}</p>
      <p style={{ margin: `${spacing.xs} 0 0`, fontSize: '13px', color: colors.textSecondary }}>
        <a href={c.url} target="_blank" rel="noreferrer" style={{ color: colors.textSecondary }}>{c.source}</a>
        {' · '}{`checked ${c.checked}`}{' · '}{EVIDENCE_TEXT[c.id]?.limits}
      </p>
    </details>
  );
}

export default EvidenceHint;
