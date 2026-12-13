import EvidenceHint from '../components/EvidenceHint';
import { useDocumentTitle } from '../utils/useDocumentTitle';
import { useCallback, useEffect, useState, useRef } from 'react';
import { Link } from 'react-router-dom';
import { getCheckin, answerCheckin, type CheckinItem, type CheckinOutcome } from '../api';
import { getColors, spacing, borderRadius, getShadows } from '../colors';
import { useTheme } from '../context/ThemeContext';
import { useToast } from '../components/Toast';
import { CookedMark } from '../components/CookedMark';
import { getEmojiForCategory } from '../defaults';
import Glyph from '../components/ui/Glyph';
import { pictureFor } from '../components/items/cardTime';

type Done = { item: CheckinItem; outcome: CheckinOutcome };

const addDays = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/**
 * The check-in (research wave 1, PANTRYPAL_ROADMAP 5b, monorepo research/IMPLEMENTED.md): everything past its date,
 * one card after another. One tap each (U, T and S on a keyboard), skip any, stop any time; nothing is graded. Each
 * answer lands the next card (pp-land); answered items slide into Done; the last one closes with the cooked mark.
 */
export function CheckinPage() {
  useDocumentTitle("Check in");
  const { isDark, highContrast } = useTheme();
  const colors = getColors(isDark, highContrast);
  const shadows = getShadows(isDark);
  const toast = useToast();
  const [queue, setQueue] = useState<CheckinItem[] | null>(null);
  const [total, setTotal] = useState(0);
  const [done, setDone] = useState<Done[]>([]);
  const [busy, setBusy] = useState(false);
  const [keyboardUsed, setKeyboardUsed] = useState(false);
  const [keeping, setKeeping] = useState(false);
  const [newDate, setNewDate] = useState('');

  useEffect(() => {
    getCheckin().then((r) => { setQueue(r.items); setTotal(r.items.length); }).catch(() => setQueue([]));
  }, []);

  const current = queue?.[0] ?? null;
  const answer = useCallback(async (outcome: CheckinOutcome, date?: string) => {
    if (!current || busy) return;
    setBusy(true);
    try {
      await answerCheckin(current.id, outcome, date);
      answered.current = true;
      setDone((d) => [{ item: current, outcome }, ...d]);
      setQueue((q) => (q ? q.slice(1) : q));
      setKeeping(false);
      setNewDate('');
    } catch (e: unknown) {
      const detail = (e as { response?: { data?: { detail?: string } } })?.response?.data?.detail;
      toast.error(detail === 'use_by' ? "A use-by date is about safety, so it can't be marked still good." : "That didn't save. Try again.");
    } finally {
      setBusy(false);
    }
  }, [current, busy, toast]);

  // After an answer the card is replaced: move focus to the new card's name so keyboard and screen reader users stay
  // on the card instead of dropping to the page.
  const nameRef = useRef<HTMLElement | null>(null);
  const doneRef = useRef<HTMLHeadingElement | null>(null);
  const answered = useRef(false);
  useEffect(() => {
    if (answered.current) (nameRef.current ?? doneRef.current)?.focus();   // the last answer lands on "All checked in"
  }, [current?.id]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.metaKey || e.ctrlKey || e.altKey) return;
      setKeyboardUsed(true);
      const k = e.key.toLowerCase();
      if (k === 'u') answer('used');
      else if (k === 't') answer('tossed');
      else if (k === 's') answer('skipped');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [answer]);

  const position = total - (queue?.length ?? 0) + 1;
  const dotColor = (o: CheckinOutcome) => (o === 'used' || o === 'some' ? colors.success : o === 'tossed' ? colors.primary : colors.textSecondary);
  const when = (i: CheckinItem) => (i.days_past == null ? '' : (i.days_past === 1 ? `date was yesterday` : `date was ${i.days_past} days ago`));
  const outcomeLabel = (o: CheckinOutcome) => (({"kept": "kept", "skipped": "skipped", "some": "some of each", "tossed": "tossed", "used": "used"}) as Record<string, string>)[String(o)] ?? '';

  const card = { background: colors.card, border: `1px solid ${colors.border}`, borderRadius: '24px', padding: spacing.xl, boxShadow: shadows.medium };
  const big = (primary: boolean) => ({
    flex: '1 1 160px', minHeight: '64px', borderRadius: '16px', fontSize: '18px', fontWeight: 600, cursor: busy ? 'default' : 'pointer', fontFamily: 'inherit',
    border: primary ? 'none' : `1px solid ${colors.border}`, background: primary ? colors.primary : colors.card, color: primary ? colors.onPrimary : colors.textPrimary,
  });
  const small = { minHeight: '48px', padding: '0 18px', borderRadius: '14px', border: `1px solid ${colors.border}`, background: colors.card, color: colors.textPrimary, fontSize: '16px', fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' };
  // Design pass 2026-12-03: the (U) (T) (S) hints show only once someone has pressed a key on this page. A mouse user
  // never sees them, and a keyboard user finds them after the first key (the keys work from the start either way).
  const key = { fontSize: '13px', opacity: 0.75, marginLeft: '6px', display: keyboardUsed ? 'inline' : 'none' };

  if (queue === null) return <div style={{ padding: spacing.xl, color: colors.textSecondary }}>Loading the check-in…</div>;

  return (
    <div style={{ padding: spacing.xl, maxWidth: '1100px' }}>
      <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: spacing.lg, flexWrap: 'wrap', marginBottom: spacing.xl }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <Link to="/inventory" style={{ fontSize: '13px', fontWeight: 700, color: colors.primary, textDecoration: 'none' }}>Inventory · Check-in</Link>
          <h1 style={{ margin: 0, fontSize: '30px', fontWeight: 700, color: colors.textPrimary }}>
            {total ? (total === 1 ? `${total} thing to check in on` : `${total} things to check in on`) : "Nothing to check in on"}
          </h1>
          <div style={{ fontSize: '16px', color: colors.textSecondary }}>{total ? "Past their date. One tap each, skip any, stop any time." : "Everything past its date has an answer."}</div>
        </div>
      </div>

      <div style={{ display: 'flex', gap: spacing.xl, flexWrap: 'wrap', alignItems: 'flex-start' }}>
        <div style={{ flex: '1 1 420px', minWidth: 0 }}>
          {current ? (
            <section key={current.id} className="pp-land" aria-labelledby="checkin-name" style={{ ...card, display: 'flex', flexDirection: 'column', gap: spacing.lg }}>
              {/* Progress sits on the card it counts (design pass 2026-12-03); it was a pill up in the header. */}
              <div aria-label={`Item ${position} of ${total}`} role="status"
                style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                <span style={{ fontSize: '14px', fontWeight: 600, color: colors.textSecondary, fontVariantNumeric: 'tabular-nums' }}>{`${position} of ${total}`}</span>
                <span aria-hidden="true" style={{ display: 'flex', gap: '5px', flexWrap: 'wrap' }}>
                  {[...done].reverse().map((d) => <span key={`d${d.item.id}`} className="pp-slide-in" style={{ width: 9, height: 9, borderRadius: '50%', background: dotColor(d.outcome) }} />)}
                  {queue.map((i, n) => <span key={`q${i.id}`} style={{ width: 9, height: 9, borderRadius: '50%', background: n === 0 ? colors.textPrimary : colors.border }} />)}
                </span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: spacing.lg }}>
                <span aria-hidden="true" style={{ width: 64, height: 64, borderRadius: '16px', background: colors.warningBg, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '30px', flex: 'none', overflow: 'hidden' }}>
                  {(() => { const pic = pictureFor(current, isDark); return pic ? <img src={pic.src} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <Glyph emoji={getEmojiForCategory(current.category || '')} size={30} />; })()}
                </span>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', minWidth: 0 }}>
                  <span id="checkin-name" ref={nameRef} tabIndex={-1} translate="no" style={{ outline: 'none', fontSize: '28px', fontWeight: 700, color: colors.textPrimary, overflowWrap: 'anywhere' }}>{current.name}</span>
                  <span style={{ fontSize: '15px', color: colors.textSecondary }}>
                    {[current.quantity && current.quantity > 1 ? String(current.quantity) : null, current.location, when(current)].filter(Boolean).join(' · ')}
                  </span>
                </div>
              </div>
              {current.date_kind === 'use_by' && (
                <div data-testid="checkin-use-by" style={{ fontSize: '15px', color: colors.textSecondary }}>Its use-by date has passed, so it is not one to keep.</div>
              )}
              <div style={{ fontSize: '22px', fontWeight: 600, color: colors.textPrimary }}>{((current.quantity || 1) === 1 ? `Did you get to it?` : `Did you get to them?`)}</div>
              <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
                <button type="button" disabled={busy} onClick={() => answer('used')} style={big(true)}>
                  {((current.quantity || 1) === 1 ? `Used it` : `Used them`)}<span aria-hidden="true" style={key}>(U)</span>
                </button>
                <button type="button" disabled={busy} onClick={() => answer('tossed')} style={big(false)}>
                  {((current.quantity || 1) === 1 ? `Tossed it` : `Tossed them`)}<span aria-hidden="true" style={key}>(T)</span>
                </button>
              </div>
              <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', alignItems: 'center' }}>
                {(current.quantity || 1) > 1 && <button type="button" disabled={busy} onClick={() => answer('some')} style={small}>Some of each</button>}
                {current.date_kind !== 'use_by' && <button type="button" disabled={busy} aria-expanded={keeping} onClick={() => setKeeping((v) => !v)} style={small}>Still good</button>}
                <button type="button" disabled={busy} onClick={() => answer('skipped')} style={{ ...small, marginLeft: 'auto', border: 'none', background: 'transparent', color: colors.textSecondary }}>
                  {"Skip"}<span aria-hidden="true" style={key}>(S)</span>
                </button>
              </div>
              {keeping && current.date_kind !== 'use_by' && (
                <div className="pp-slide-in" style={{ display: 'flex', flexDirection: 'column', gap: '10px', background: colors.background, border: `1px solid ${colors.border}`, borderRadius: '16px', padding: spacing.lg }}>
                  <span style={{ fontSize: '15px', fontWeight: 600, color: colors.textPrimary }}>Keep it. When should we look again?</span>
                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                    <button type="button" disabled={busy} onClick={() => answer('kept', addDays(3))} style={small}>In 3 days</button>
                    <button type="button" disabled={busy} onClick={() => answer('kept', addDays(7))} style={small}>In a week</button>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '14px', color: colors.textSecondary }}>
                      {"On"}
                      <input type="date" value={newDate} min={addDays(0)} onChange={(e) => setNewDate(e.target.value)}
                        style={{ minHeight: '44px', borderRadius: '10px', border: `1px solid ${colors.border}`, background: colors.card, color: colors.textPrimary, padding: '0 10px', fontFamily: 'inherit' }} />
                    </label>
                    <button type="button" disabled={busy || !newDate} onClick={() => answer('kept', newDate)} style={{ ...small, opacity: newDate ? 1 : 0.5 }}>Keep</button>
                    <button type="button" disabled={busy} onClick={() => answer('kept')} style={{ ...small, border: 'none', background: 'transparent', color: colors.textSecondary }}>Keep the date</button>
                  </div>
                </div>
              )}
              <div style={{ fontSize: '14px', color: colors.textSecondary, lineHeight: 1.5 }}>Each answer brings up the next one. Nothing is graded, and leaving halfway keeps what you answered.</div>
              {/* Research wave 3 (5a): the one "Why this works" on this screen */}
              <EvidenceHint claim="tracking" />
            </section>
          ) : (
            <section className="pp-land" role="status" style={{ ...card, display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', gap: spacing.md, padding: '48px 24px' }}>
              <span style={{ color: colors.success }}><CookedMark celebrate={done.length > 0} size={56} /></span>
              <h2 ref={doneRef} tabIndex={-1} style={{ outline: 'none', margin: 0, fontSize: '24px', color: colors.textPrimary }}>{done.length ? "All checked in" : "Nothing to check in on"}</h2>
              <p style={{ margin: 0, fontSize: '16px', color: colors.textSecondary, maxWidth: '420px' }}>{done.length ? (done.length === 1 ? `Thanks. ${done.length} answer saved.` : `Thanks. ${done.length} answers saved.`) : "When something passes its date, it shows up here for a quick answer."}</p>
              <Link to="/inventory" style={{ ...small, display: 'inline-flex', alignItems: 'center', textDecoration: 'none' }}>Back to the pantry</Link>
            </section>
          )}
        </div>

        {(queue.length > 1 || done.length > 0) && (
          <aside style={{ flex: '0 1 320px', display: 'flex', flexDirection: 'column', gap: '10px', minWidth: '240px' }}>
            {queue.length > 1 && (
              <>
                <h2 style={{ margin: 0, fontSize: '14px', fontWeight: 700, color: colors.primary }}>Up next</h2>
                {queue.slice(1, 6).map((i) => (
                  <div key={i.id} style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', background: colors.card, border: `1px solid ${colors.border}`, borderRadius: borderRadius.md, padding: '12px 14px' }}>
                    <span translate="no" style={{ fontWeight: 600, color: colors.textPrimary }}>{i.name}</span>
                    <span style={{ fontSize: '13px', color: colors.textSecondary, whiteSpace: 'nowrap' }}>{when(i)}</span>
                  </div>
                ))}
                {queue.length > 6 && <span style={{ fontSize: '13px', color: colors.textSecondary }}>{(queue.length - 6 === 1 ? `and ${queue.length - 6} more` : `and ${queue.length - 6} more`)}</span>}
              </>
            )}
            {done.length > 0 && (
              <>
                <h2 style={{ margin: queue.length > 1 ? '10px 0 0' : 0, fontSize: '14px', fontWeight: 700, color: colors.primary }}>Done</h2>
                {done.map((d) => (
                  <div key={d.item.id} className="pp-slide-in" style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', background: colors.background, borderRadius: borderRadius.md, padding: '10px 14px' }}>
                    <span translate="no" style={{ color: colors.textPrimary }}>{d.item.name}</span>
                    <span style={{ fontSize: '13px', fontWeight: 600, color: dotColor(d.outcome) }}>{outcomeLabel(d.outcome)}</span>
                  </div>
                ))}
              </>
            )}
          </aside>
        )}
      </div>
    </div>
  );
}

export default CheckinPage;
