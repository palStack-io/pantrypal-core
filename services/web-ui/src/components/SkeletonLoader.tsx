import { type CSSProperties } from 'react';
import { getColors, borderRadius, spacing } from '../colors';
import { useTheme } from '../context/ThemeContext';

interface SkeletonBlockProps {
  width?: string;
  height?: string;
  style?: CSSProperties;
}

function SkeletonBlock({ width = '100%', height = '16px', style = {} }: SkeletonBlockProps) {
  // A soft light sweeps across the bone (polish wave 2, W2): calmer than the old whole-block opacity pulse. motion.css
  // `.pp-sheen`; the global reduced-motion rule stills it to a plain bone.
  return <div className="pp-sheen" style={{ width, height, borderRadius: borderRadius.sm, ...style }} />;
}

interface SkeletonProps {
  count?: number;
}

export function InventorySkeleton({ count = 6 }: SkeletonProps) {
  const { isDark, highContrast } = useTheme();
  const colors = getColors(isDark, highContrast);
  const bg = isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.08)';

  return (
    <>
      <div role="status" aria-label="Loading…" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: spacing.lg }}>
        {Array.from({ length: count }).map((_, i) => (
          <div key={i} style={{ backgroundColor: colors.card, borderRadius: borderRadius.lg, border: `1px solid ${colors.border}`, padding: spacing.lg }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: spacing.md }}>
              <SkeletonBlock width="60%" height="20px" style={{ backgroundColor: bg }} />
              <SkeletonBlock width="24px" height="24px" style={{ backgroundColor: bg, borderRadius: '50%' }} />
            </div>
            <SkeletonBlock width="40%" height="14px" style={{ backgroundColor: bg, marginBottom: spacing.sm }} />
            <SkeletonBlock width="100%" height="14px" style={{ backgroundColor: bg, marginBottom: spacing.sm }} />
            <div style={{ display: 'flex', gap: spacing.sm, marginTop: spacing.md }}>
              <SkeletonBlock width="80px" height="28px" style={{ backgroundColor: bg, borderRadius: borderRadius.md }} />
              <SkeletonBlock width="80px" height="28px" style={{ backgroundColor: bg, borderRadius: borderRadius.md }} />
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

export function RecipeSkeleton({ count = 4 }: SkeletonProps) {
  const { isDark, highContrast } = useTheme();
  const colors = getColors(isDark, highContrast);
  const bg = isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.08)';

  return (
    <>
      <div role="status" aria-label="Loading…" style={{ display: 'flex', flexDirection: 'column', gap: spacing.md }}>
        {Array.from({ length: count }).map((_, i) => (
          <div key={i} style={{ backgroundColor: colors.card, borderRadius: borderRadius.lg, border: `1px solid ${colors.border}`, padding: spacing.lg, display: 'flex', gap: spacing.lg, alignItems: 'center' }}>
            <SkeletonBlock width="80px" height="80px" style={{ backgroundColor: bg, borderRadius: borderRadius.md, flexShrink: 0 }} />
            <div style={{ flex: 1 }}>
              <SkeletonBlock width="55%" height="20px" style={{ backgroundColor: bg, marginBottom: spacing.sm }} />
              <SkeletonBlock width="80%" height="14px" style={{ backgroundColor: bg, marginBottom: spacing.sm }} />
              <SkeletonBlock width="40%" height="14px" style={{ backgroundColor: bg }} />
            </div>
            <SkeletonBlock width="80px" height="32px" style={{ backgroundColor: bg, borderRadius: borderRadius.md, flexShrink: 0 }} />
          </div>
        ))}
      </div>
    </>
  );
}

/** Picture-card grid placeholder for the recipe library and match results (polish wave 2, W2): the page shows the
 *  shape of what is coming instead of the word "Loading". */
export function RecipeGridSkeleton({ count = 6 }: SkeletonProps) {
  const { isDark, highContrast } = useTheme();
  const colors = getColors(isDark, highContrast);
  const bg = isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.06)';
  return (
    <div role="status" aria-label="Loading…" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: spacing.lg }}>
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} data-skeleton-card style={{ background: colors.card, border: `1px solid ${colors.border}`, borderRadius: borderRadius.lg, overflow: 'hidden' }}>
          <SkeletonBlock height="140px" style={{ backgroundColor: bg, borderRadius: 0 }} />
          <div style={{ padding: spacing.md }}>
            <SkeletonBlock width="70%" height="18px" style={{ backgroundColor: bg, marginBottom: spacing.sm }} />
            <SkeletonBlock width="45%" height="13px" style={{ backgroundColor: bg, marginBottom: spacing.md }} />
            <SkeletonBlock height="40px" style={{ backgroundColor: bg, borderRadius: borderRadius.md }} />
          </div>
        </div>
      ))}
    </div>
  );
}

/** Insights while its numbers load (polish wave 2, W2): the page's own shape, not a lone logo in an empty screen. */
export function InsightsSkeleton() {
  const { isDark, highContrast } = useTheme();
  const colors = getColors(isDark, highContrast);
  const bg = isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.06)';
  const card = { background: colors.card, border: `1px solid ${colors.border}`, borderRadius: borderRadius.lg, padding: spacing.lg } as const;
  return (
    <div role="status" aria-label="Loading…" style={{ padding: spacing.xl, maxWidth: '1400px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: spacing.lg }}>
      <SkeletonBlock width="180px" height="28px" style={{ backgroundColor: bg }} />
      <div style={{ ...card, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }} data-skeleton-card>
        <div style={{ flex: 1 }}>
          <SkeletonBlock width="64px" height="48px" style={{ backgroundColor: bg, marginBottom: spacing.sm }} />
          <SkeletonBlock width="40%" height="16px" style={{ backgroundColor: bg }} />
        </div>
        <SkeletonBlock width="96px" height="96px" style={{ backgroundColor: bg, borderRadius: '50%' }} />
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 400px), 1fr))', gap: spacing.lg }}>
        {[0, 1].map((i) => (
          <div key={i} style={card} data-skeleton-card>
            {[0, 1, 2, 3].map((j) => <SkeletonBlock key={j} height="14px" style={{ backgroundColor: bg, marginBottom: spacing.md }} />)}
          </div>
        ))}
      </div>
    </div>
  );
}
