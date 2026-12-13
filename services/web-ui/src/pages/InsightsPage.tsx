import { InsightsSkeleton } from '../components/SkeletonLoader';
import { CountUp } from '../components/ui/CountUp';
import { useDocumentTitle } from '../utils/useDocumentTitle';
import { useState, useEffect } from 'react';
import { ChevronRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { getColors, spacing, borderRadius, getShadows, getFreshness, typography } from '../colors';
import { getEmojiForCategory, getEmojiForLocation } from '../defaults';
import { useTheme } from '../context/ThemeContext';
import { getItemStats } from '../api';
import EmptyState from '../components/EmptyState';
import Glyph from '../components/ui/Glyph';

interface InsightStats {
  total_items: number;
  locations_count: number;
  categories_count: number;
  expiring_soon: number;
  manually_added_count: number;
}

interface BreakdownEntry {
  count: number;
}

interface ExpiryBreakdown {
  expired: number;
  expiringSoon: number;
  fresh: number;
  noDate: number;
}

/** `onShowExpiring` opens the pantry filtered to what is expiring (App owns the filter state). */
export function InsightsPage({ onShowExpiring }: { onShowExpiring?: () => void } = {}) {
  const { isDark, highContrast } = useTheme();
  useDocumentTitle("Insights");
  const colors = getColors(isDark, highContrast);
  const shadows = getShadows(isDark);
  const fresh = getFreshness(isDark);
  // No useItems() here any more. Every figure on this page is pantry-wide and
  // comes from /api/items/stats, so pulling a page of 50 items was both the
  // source of the scope bug above and a wasted request on every visit.
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [stats, setStats] = useState<InsightStats>({ total_items: 0, locations_count: 0, categories_count: 0, expiring_soon: 0, manually_added_count: 0 });
  const [categoryBreakdown, setCategoryBreakdown] = useState<[string, BreakdownEntry][]>([]);
  const [locationBreakdown, setLocationBreakdown] = useState<[string, BreakdownEntry][]>([]);
  const [expiryBreakdown, setExpiryBreakdown] = useState<ExpiryBreakdown>({ expired: 0, expiringSoon: 0, fresh: 0, noDate: 0 });

  // *** EVERY NUMBER ON THIS PAGE COMES FROM ONE REQUEST. ***
  //
  // It used to come from two, at different scopes, and the seam was visible:
  // `expired` and `expiringSoon` were read from /api/items/stats (pantry-wide)
  // while `fresh` and `noDate` were counted from useItems()'s 50-item page. On
  // a 96-item pantry the donut's four slices summed to 63 and it reported
  // "70% fresh" where the truth was 80%. "Total quantity" was the page's sum
  // too -- 158 against a real 248 -- sitting directly beside a tile reading
  // "96 items tracked".
  //
  // /api/items/stats now returns all four buckets, the quantity and the
  // location/category facets, so there is nothing left to derive and no second
  // scope to disagree with -- including "How items got here", which used to
  // subtract a page-scoped manual count from a pantry-wide total and so
  // reported a "Scanned" figure that was neither.
  useEffect(() => {
    getItemStats().then(s => {
      // `?? 0` on every field, not decoration: an older api-gateway that does
      // not yet send `manually_added` made "Scanned" render the literal string
      // NaN (total - undefined). A number this page prints must never be able
      // to come out as NaN because a deploy is half-rolled.
      setStats(prev => ({
        ...prev,
        total_items: s.total ?? 0,
        manually_added_count: s.manually_added ?? 0,
        expiring_soon: s.expiring_soon ?? 0,
        locations_count: s.locations?.length ?? 0,
        categories_count: s.categories?.length ?? 0,
      }));
      setExpiryBreakdown({
        expired: s.expired ?? 0,
        expiringSoon: s.expiring_soon ?? 0,
        fresh: s.fresh ?? 0,
        noDate: s.no_date ?? 0,
      });
      // Ranked by count, and the bar is drawn from count too -- they used to
      // disagree, so Basement Pantry (7 items, quantity 77) drew the shortest
      // bar on a row whose label led with the quantity.
      setLocationBreakdown((s.locations ?? []).slice(0, 5).map(f => [f.name, { count: f.count }]));
      setCategoryBreakdown((s.categories ?? []).slice(0, 5).map(f => [f.name, { count: f.count }]));
    }).then(() => setFailed(false), () => setFailed(true)).finally(() => setLoading(false));
  }, [attempt]);

  if (loading) return <InsightsSkeleton />;

  if (failed) {
    return (
      <div style={{ padding: spacing.xl, maxWidth: '1400px', margin: '0 auto' }}>
        <h1 style={{ fontSize: '28px', fontWeight: 700, color: colors.textPrimary, margin: `0 0 ${spacing.xl}` }}>Insights</h1>
        <EmptyState title="We couldn't load your figures" body="Check your connection and try again."
          action={<button type="button" onClick={() => { setLoading(true); setAttempt(n => n + 1); }} style={{ minHeight: 44, padding: '0 18px', borderRadius: borderRadius.md, border: `1px solid ${colors.border}`, background: colors.card, color: colors.textPrimary, font: 'inherit', fontWeight: 600, cursor: 'pointer' }}>Try again</button>} />
      </div>
    );
  }

  if (stats.total_items === 0) {
    return (
      <div style={{ padding: spacing.xl, maxWidth: '1400px', margin: '0 auto' }}>
        <h1 style={{ fontSize: '28px', fontWeight: 700, color: colors.textPrimary, margin: `0 0 ${spacing.xl}` }}>Insights</h1>
        <EmptyState title="Nothing to show yet" body="Add a few things to your pantry and this page shows what to use first, where it all is, and what kinds of food you keep."
          action={<Link to="/inventory" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '0 18px', borderRadius: borderRadius.md, background: colors.primary, color: colors.onPrimary, fontWeight: 600, textDecoration: 'none' }}>Go to your pantry</Link>} />
      </div>
    );
  }

  return (
    <div style={{ padding: spacing.xl, maxWidth: '1400px', margin: '0 auto' }}>
      <div style={{ marginBottom: spacing.xl }}>
        {/* No icon in the title (polish 2026-11-30): no other page has one. */}
        <div style={{ marginBottom: spacing.sm }}>
          <h1 style={{ fontSize: '28px', fontWeight: 700, color: colors.textPrimary, margin: 0 }}>Insights</h1>
        </div>
        <p style={{ fontSize: '16px', color: colors.textSecondary, margin: 0 }}>What's in your pantry, and what to use first.</p>
      </div>

      {/* One number earns the size — the one you can act on — with the expiry
          split beside it as a proportion you can read at a glance. The page
          previously opened with four equally-weighted emoji tiles and no chart
          at all, on a page called Insights. */}
      <div style={{ marginBottom: spacing.xl }}>
        <div style={{ background: colors.card, border: `1px solid ${colors.border}`, borderRadius: borderRadius.xl, padding: spacing.xl, boxShadow: shadows.small, display: 'flex', flexWrap: 'wrap', gap: spacing.xl, alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ minWidth: '220px' }}>
            {/* Design pass 2026-12-03: the number you can act on opens the list you act on. */}
            {/* The filter lives in App state, not the address, so this is a button (like the side nav's filter rows): a
                link would open an unfiltered pantry in a new tab. Nothing due this week: just the number. */}
            {stats.expiring_soon > 0 && onShowExpiring ? (
            <button type="button" data-testid="insights-hero-link" onClick={onShowExpiring}
              style={{ display: 'block', textAlign: 'left', background: 'none', border: 0, padding: 0, font: 'inherit', cursor: 'pointer', color: 'inherit', borderRadius: borderRadius.md }}>
            <div style={{ fontSize: '52px', fontWeight: typography.weight.bold, letterSpacing: '-0.035em', lineHeight: 0.95, color: stats.expiring_soon > 0 ? fresh.urgent.fg : fresh.fresh.fg, fontVariantNumeric: 'tabular-nums' }}>
              <CountUp value={stats.expiring_soon} />
            </div>
            <div style={{ fontSize: typography.size.base, fontWeight: typography.weight.semibold, marginTop: spacing.sm, color: colors.textPrimary }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>{((stats.expiring_soon) === 1 ? `item needs using this week` : `items need using this week`)}<ChevronRight size={16} aria-hidden="true" style={{ color: colors.textSecondary }} /></span>
            </div>
            </button>
            ) : (
            <div>
            <div style={{ fontSize: '52px', fontWeight: typography.weight.bold, letterSpacing: '-0.035em', lineHeight: 0.95, color: stats.expiring_soon > 0 ? fresh.urgent.fg : fresh.fresh.fg, fontVariantNumeric: 'tabular-nums' }}>
              <CountUp value={stats.expiring_soon} />
            </div>
            <div style={{ fontSize: typography.size.base, fontWeight: typography.weight.semibold, marginTop: spacing.sm, color: colors.textPrimary }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>{((stats.expiring_soon) === 1 ? `item needs using this week` : `items need using this week`)}<ChevronRight size={16} aria-hidden="true" style={{ color: colors.textSecondary }} /></span>
            </div>
            </div>
            )}
            <div style={{ fontSize: typography.size.sm, color: colors.textSecondary, marginTop: '4px' }}>
              {expiryBreakdown.expired > 0 ? `${expiryBreakdown.expired} past ${expiryBreakdown.expired === 1 ? 'its' : 'their'} date · ` : ''}{`${stats.total_items} tracked in total`}
            </div>
          </div>
          <ExpiryDonut breakdown={expiryBreakdown} colors={colors} fresh={fresh} />
        </div>
      </div>

      {/* Polish audit #14 (2026-11-29): four equal tiles became one quiet line. Design pass 2026-12-03: "Total quantity"
          dropped (a sum of cans and grams means nothing), and how items got here joined this line. */}
      <dl style={{ margin: `0 0 ${spacing.xl}`, display: 'flex', flexWrap: 'wrap', gap: `${spacing.sm} ${spacing.xl}`, padding: `0 ${spacing.xs}` }}>
        {[
          { value: stats.locations_count, label: stats.locations_count === 1 ? "Location" : "Locations" },
          { value: stats.categories_count, label: stats.categories_count === 1 ? "Category" : "Categories" },
        ].map((m) => (
          <div key={m.label} style={{ display: 'flex', alignItems: 'baseline', gap: spacing.sm }}>
            <dt style={{ order: 1, fontSize: typography.size.sm, color: colors.textSecondary }}>{m.label}</dt>
            <dd style={{ margin: 0, order: 0, fontSize: typography.size.xl, fontWeight: typography.weight.bold, color: colors.textPrimary, fontVariantNumeric: 'tabular-nums' }}><CountUp value={m.value} /></dd>
          </div>
        ))}
        {stats.total_items > 0 && (
          <div style={{ display: 'flex', alignItems: 'baseline', gap: spacing.sm }}>
            <dt style={{ fontSize: typography.size.sm, color: colors.textSecondary }}>How items got here</dt>
            <dd style={{ margin: 0, fontSize: typography.size.sm, color: colors.textPrimary, fontVariantNumeric: 'tabular-nums' }}>
              {`${stats.manually_added_count} typed in, ${Math.max(0, stats.total_items - stats.manually_added_count)} scanned`}
            </dd>
          </div>
        )}
      </dl>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 400px), 1fr))', gap: spacing.xl }}>
        <div>
          <h2 style={{ fontSize: typography.size.sm, fontWeight: typography.weight.semibold, color: colors.textSecondary, marginBottom: spacing.md }}>Top categories</h2>
          <div style={{ background: colors.card, border: `1px solid ${colors.border}`, borderRadius: borderRadius.lg, overflow: 'hidden', boxShadow: shadows.medium }}>
            {categoryBreakdown.length > 0 ? categoryBreakdown.map(([category, data], index) => (
              <div key={category}>
                {index > 0 && <div style={{ height: '1px', background: colors.border, marginLeft: spacing.lg, marginRight: spacing.lg }} />}
                <RankedBar icon={getEmojiForCategory(category)} title={category} subtitle={((data.count) === 1 ? `${data.count} item` : `${data.count} items`)} count={data.count} max={categoryBreakdown[0]?.[1].count || 1} colors={colors} />
              </div>
            )) : (
              <EmptyState size="sm" title="No categories yet" body="Categories appear here once your items have them." />
            )}
          </div>
        </div>

        <div>
          <h2 style={{ fontSize: typography.size.sm, fontWeight: typography.weight.semibold, color: colors.textSecondary, marginBottom: spacing.md }}>Top locations</h2>
          <div style={{ background: colors.card, border: `1px solid ${colors.border}`, borderRadius: borderRadius.lg, overflow: 'hidden', boxShadow: shadows.medium }}>
            {locationBreakdown.length > 0 ? locationBreakdown.map(([location, data], index) => (
              <div key={location}>
                {index > 0 && <div style={{ height: '1px', background: colors.border, marginLeft: spacing.lg, marginRight: spacing.lg }} />}
                <RankedBar icon={getEmojiForLocation(location)} title={location} subtitle={((data.count) === 1 ? `${data.count} item` : `${data.count} items`)} count={data.count} max={locationBreakdown[0]?.[1].count || 1} colors={colors} />
              </div>
            )) : (
              <EmptyState size="sm" title="No locations yet" body="Locations appear here once your items have them." />
            )}
          </div>
        </div>
      </div>

    </div>
  );
}

/**
 * Expiry split as a proportion. A conic gradient, so there is no chart library
 * and no SVG arc maths — the four slices are just stops around a circle.
 */
function ExpiryDonut({ breakdown, colors, fresh }: {
  breakdown: ExpiryBreakdown;
  colors: ReturnType<typeof getColors>;
  fresh: ReturnType<typeof getFreshness>;
}) {
  const total = breakdown.fresh + breakdown.expiringSoon + breakdown.expired + breakdown.noDate;
  if (total === 0) return null;

  const slices = [
    { v: breakdown.fresh, c: fresh.fresh.fg, label: "Fresh" },
    { v: breakdown.expiringSoon, c: fresh.soon.fg, label: "Soon" },
    { v: breakdown.expired, c: fresh.expired.fg, label: "Expired" },
    { v: breakdown.noDate, c: fresh.none.fg, label: "No date" },
  ];

  let cursor = 0;
  const stops = slices
    .filter(s => s.v > 0)
    .map(s => {
      const from = (cursor / total) * 100;
      cursor += s.v;
      const to = (cursor / total) * 100;
      // A hairline of the card's colour between slices: neighbouring colours are close in lightness.
      const gap = slices.filter(x => x.v > 0).length > 1 ? 0.8 : 0;
      return `${s.c} ${from}% ${Math.max(from, to - gap)}%, ${colors.card} ${Math.max(from, to - gap)}% ${to}%`;
    })
    .join(', ');

  const pctFresh = Math.round((breakdown.fresh / total) * 100);

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: spacing.xl, flexWrap: 'wrap' }}>
      <div style={{ position: 'relative', width: '116px', height: '116px', flexShrink: 0 }}>
        <div role="img" aria-label={`${slices.map(s => `${s.label} ${s.v}`).join(', ')}, of ${total}`} style={{ position: 'absolute', inset: 0, borderRadius: '50%', background: `conic-gradient(${stops})` }} />
        <div style={{ position: 'absolute', inset: '17px', borderRadius: '50%', background: colors.card }} />
        <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column' }}>
          <span style={{ fontSize: typography.size.lg, fontWeight: typography.weight.bold, letterSpacing: typography.tracking.tight, color: colors.textPrimary }}><CountUp value={pctFresh} format={(n) => `${Math.round(n)}%`} /></span>
          <span style={{ fontSize: typography.size.xs, color: colors.textSecondary }}>fresh</span>
        </div>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '7px' }}>
        {slices.filter(s => s.v > 0).map(s => (
          <span key={s.label} style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: typography.size.sm, color: colors.textSecondary }}>
            <i style={{ width: '9px', height: '9px', borderRadius: '50%', background: s.c, display: 'block', flexShrink: 0 }} />
            {s.label} <b style={{ color: colors.textPrimary, fontVariantNumeric: 'tabular-nums' }}><CountUp value={s.v} /></b>
          </span>
        ))}
      </div>
    </div>
  );
}

/**
 * A ranked row where the bar length is the datum, so the list IS the chart.
 * Replaces a row that put the count in a pill and left the comparison to the
 * reader.
 */
function RankedBar({ icon, title, subtitle, count, max, colors }: {
  icon: string; title: string; subtitle: string; count: number; max: number;
  colors: ReturnType<typeof getColors>;
}) {
  const pct = max > 0 ? Math.max((count / max) * 100, 4) : 0;
  return (
    <div style={{ padding: `${spacing.md} ${spacing.lg}` }}>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: spacing.md, marginBottom: '6px' }}>
        <span style={{ display: 'flex', alignItems: 'center', gap: '9px', minWidth: 0 }}>
          <Glyph emoji={icon} size={16} style={{ color: colors.textSecondary }} />
          <span translate="no" style={{ fontSize: typography.size.base, fontWeight: typography.weight.semibold, color: colors.textPrimary, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{title}</span>
        </span>
        <span style={{ fontSize: typography.size.sm, color: colors.textSecondary, flexShrink: 0, fontVariantNumeric: 'tabular-nums' }}>{subtitle}</span>
      </div>
      <div style={{ height: '7px', borderRadius: borderRadius.full, background: colors.accentBg, overflow: 'hidden' }}>
        <div style={{ width: `${pct}%`, height: '100%', borderRadius: borderRadius.full, background: colors.primary }} />
      </div>
    </div>
  );
}

export default InsightsPage;
