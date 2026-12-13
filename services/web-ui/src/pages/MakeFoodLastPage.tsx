import { useEffect, useMemo, useState } from 'react';
import { Leaf, Search } from 'lucide-react';
import { getAllTips, getMyTips, type MyTip, type Tip, type TipKind } from '../api';
import { getColors, spacing, borderRadius, typography } from '../colors';
import { useTheme } from '../context/ThemeContext';
import { useDocumentTitle } from '../utils/useDocumentTitle';
import { formatDate } from '../utils/dateUtils';
import { daysText, tipText } from '../components/tips/tipText';

const KINDS: TipKind[] = ['produce', 'dairy', 'eggs', 'bakery', 'leftovers', 'pantry', 'dates', 'general'];

/** Lower case with accents taken off, so "nevera" finds "Nevera" and "platano" finds "plátano". */
const fold = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

/**
 * Make food last (2026-12-08: board 3 of the tips mock-ups). Every tip we hold, each with its source, plus a
 * short "For what you have now" from this pantry's soonest dates. Search reads the reader's language; the kind chips
 * narrow it. Reading only: the item page and Expiring soon are where something is done.
 */
export function MakeFoodLastPage() {
  useDocumentTitle("Make food last");
  const { isDark, highContrast } = useTheme();
  const colors = getColors(isDark, highContrast);
  const [tips, setTips] = useState<Tip[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [mine, setMine] = useState<MyTip[]>([]);
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState<TipKind | 'all'>('all');

  const load = () => {
    setFailed(false);
    getAllTips().then(setTips).catch(() => setFailed(true));
    getMyTips(3).then(setMine).catch(() => setMine([]));
  };
  useEffect(load, []);

  const shown = useMemo(() => {
    const q = fold(query.trim());
    return (tips ?? []).filter((tip) => {
      if (kind !== 'all' && tip.kind !== kind) return false;
      if (!q) return true;
      const { title, body } = tipText(tip);
      return fold(`${title} ${body} ${(({"counter": "Counter", "freezer": "Freezer", "fridge": "Fridge", "pantry": "Cupboard"}) as Record<string, string>)[String(tip.place)] ?? ''}`).includes(q);
    });
  }, [tips, query, kind]);

  const kinds = KINDS.filter((k) => tips?.some((tip) => tip.kind === k));
  const card = { background: colors.card, border: `1px solid ${colors.border}`, borderRadius: borderRadius.xl, padding: spacing.lg };
  const chip = (on: boolean) => ({
    minHeight: '40px', padding: '0 16px', borderRadius: borderRadius.full, cursor: 'pointer', fontFamily: 'inherit',
    fontSize: typography.size.sm, fontWeight: typography.weight.semibold,
    border: `1px solid ${on ? colors.textPrimary : colors.borderDark}`, background: on ? colors.textPrimary : 'transparent',
    color: on ? colors.card : colors.textPrimary, transition: 'background-color 150ms var(--ease-out), color 150ms var(--ease-out)',
  });
  const mineLine = (m: MyTip) => m.quick.kind === 'freeze' ? `Freezing keeps it about ${daysText(m.quick.days)} more.`
    : m.quick.kind === 'no_freeze' ? "Doesn't freeze well, best used soon." : tipText(m.quick.tip).title + '.';

  return (
    <div style={{ padding: spacing.xl, maxWidth: '1100px' }} data-testid="make-food-last">
      <header style={{ marginBottom: spacing.xl, display: 'flex', flexDirection: 'column', gap: '6px' }}>
        <h1 style={{ margin: 0, fontSize: '28px', fontWeight: 700, color: colors.textPrimary, textWrap: 'balance' }}>Make food last</h1>
        <p style={{ margin: 0, maxWidth: '62ch', fontSize: typography.size.base, color: colors.textSecondary, textWrap: 'pretty' }}>Small habits that keep food good for longer. Each one comes from a food safety or food storage source, linked under it.</p>
      </header>

      {mine.length > 0 && (
        <section aria-labelledby="mfl-now" style={{ marginBottom: spacing.xxl }}>
          <h2 id="mfl-now" style={{ margin: '0 0 4px', fontSize: '18px', fontWeight: 600, color: colors.textPrimary }}>For what you have now</h2>
          <p style={{ margin: `0 0 ${spacing.md}`, fontSize: typography.size.sm, color: colors.textSecondary }}>The things in your pantry with the soonest dates, and the quickest way to keep each one.</p>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(280px, 100%), 1fr))', gap: spacing.md }}>
            {mine.map((m) => (
              <li key={m.item_id} style={{ ...card, display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <span translate="no" style={{ fontSize: typography.size.base, fontWeight: 600, color: colors.textPrimary }}>{m.name}</span>
                <span style={{ fontSize: typography.size.xs, color: colors.textTertiary, fontVariantNumeric: 'tabular-nums' }}>{`Date: ${formatDate(m.expiry_date)}`}</span>
                <span style={{ display: 'flex', gap: '6px', alignItems: 'flex-start', fontSize: typography.size.sm, color: m.quick.kind === 'no_freeze' ? colors.textSecondary : colors.success }}>
                  <Leaf size={14} aria-hidden="true" style={{ flexShrink: 0, marginTop: '3px' }} />{mineLine(m)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="mfl-all">
        <h2 id="mfl-all" style={{ margin: `0 0 ${spacing.md}`, fontSize: '18px', fontWeight: 600, color: colors.textPrimary }}>Good to know</h2>
        <div style={{ display: 'flex', flexDirection: 'column', gap: spacing.md, marginBottom: spacing.lg }}>
          <label style={{ position: 'relative', maxWidth: '420px', display: 'block' }}>
            <span style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>Search the tips by food or word</span>
            <Search size={16} aria-hidden="true" style={{ position: 'absolute', left: '14px', top: '50%', transform: 'translateY(-50%)', color: colors.textTertiary }} />
            <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search tips"
              style={{ width: '100%', boxSizing: 'border-box', minHeight: '44px', padding: '0 14px 0 40px', borderRadius: borderRadius.md, border: `1px solid ${colors.borderDark}`, background: colors.card, color: colors.textPrimary, fontSize: typography.size.base }} />
          </label>
          <div role="group" aria-label="Search the tips by food or word" style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
            {(['all', ...kinds] as const).map((k) => (
              <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)} style={chip(kind === k)}>
                {k === 'all' ? "All" : (({"bakery": "Bread", "dairy": "Dairy", "dates": "Dates on labels", "eggs": "Eggs", "general": "General", "leftovers": "Leftovers", "pantry": "Cupboard", "produce": "Fruit and veg"}) as Record<string, string>)[String(k)] ?? ''}
              </button>
            ))}
          </div>
        </div>

        {failed ? (
          <div role="alert" style={{ ...card, display: 'flex', alignItems: 'center', gap: spacing.md, flexWrap: 'wrap', color: colors.textSecondary }}>
            {"The tips didn't load. Try again in a moment."}
            <button type="button" onClick={load} style={{ ...chip(false), minHeight: '36px' }}>Try again</button>
          </div>
        ) : tips && shown.length === 0 ? (
          <p style={{ color: colors.textSecondary }}>No tips match that yet. Try another word.</p>
        ) : (
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(300px, 100%), 1fr))', gap: spacing.md }}>
            {shown.map((tip) => {
              const { title, body } = tipText(tip);
              return (
                <li key={tip.id} data-testid="tip" style={{ ...card, display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  <span style={{ alignSelf: 'flex-start', fontSize: typography.size.xs, fontWeight: 600, color: colors.textSecondary }}>
                    {(({"counter": "Counter", "freezer": "Freezer", "fridge": "Fridge", "pantry": "Cupboard"}) as Record<string, string>)[String(tip.place)] ?? ''} · {(({"bakery": "Bread", "dairy": "Dairy", "dates": "Dates on labels", "eggs": "Eggs", "general": "General", "leftovers": "Leftovers", "pantry": "Cupboard", "produce": "Fruit and veg"}) as Record<string, string>)[String(tip.kind)] ?? ''}
                  </span>
                  <h3 style={{ margin: 0, fontSize: typography.size.base, fontWeight: 600, color: colors.textPrimary, textWrap: 'balance' }}>{title}</h3>
                  <p style={{ margin: 0, fontSize: typography.size.sm, lineHeight: 1.5, color: colors.textSecondary, textWrap: 'pretty' }}>{body}</p>
                  <a href={tip.source.url} target="_blank" rel="noopener noreferrer" style={{ marginTop: 'auto', fontSize: typography.size.xs, color: isDark ? colors.primary : colors.primaryDark }}>
                    {"From"} {tip.source.name}
                  </a>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

export default MakeFoodLastPage;
