import { useState } from 'react';
import { getColors, spacing, borderRadius } from '../colors';
import { useTheme } from '../context/ThemeContext';
import { Modal } from './Modal';
import ReviewStep from './add-list/ReviewStep';
import type { ReviewItem } from './add-list/types';
import { linesFromEstimates, parseTypedList, toConfirmItems } from './add-list/addShop';
import { estimateLines, confirmReceiptScan } from '../api';
import { apiErrorMessage } from '../utils/apiError';

/**
 * Type a list: one item per line ("2 milk"), checked on a review list,
 * with each line's "about" price and date and where they came from. Every plan; no AI, no quota.
 */
export default function TypedListModal({ isOpen, onClose, onSuccess }: {
  isOpen: boolean; onClose: () => void; onSuccess: (added: number, merged: number) => void;
}) {
  const { isDark, highContrast } = useTheme();
  const colors = getColors(isDark, highContrast);
  const [text, setText] = useState('');
  const [items, setItems] = useState<ReviewItem[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [wrong, setWrong] = useState(false);

  const close = () => { setText(''); setItems(null); setError(null); onClose(); };
  const lines = parseTypedList(text);
  const inputStyle: React.CSSProperties = {
    padding: '8px 10px', borderRadius: borderRadius.md, border: `1px solid ${colors.border}`,
    background: colors.card, color: colors.textPrimary, fontSize: '14px',
  };

  const check = async () => {
    setBusy(true); setError(null);
    try {
      const res = await estimateLines(lines.map((l) => ({ name: l.name })));
      setItems(linesFromEstimates(lines, res.lines));
    } catch (e) {
      setError(apiErrorMessage(e as never, "We couldn't check that list. Try again in a moment."));
    } finally { setBusy(false); }
  };
  const add = async () => {
    if (!items) return;
    setBusy(true); setError(null);
    try {
      const r = await confirmReceiptScan(toConfirmItems(items));
      setText(''); setItems(null);
      onSuccess(r.added, r.merged);
    } catch (e) {
      setError(apiErrorMessage(e as never, "That didn't add. Try again in a moment."));
    } finally { setBusy(false); }
  };
  const visible = (items ?? []).filter((i) => !i.deleted);

  return (
    <Modal isOpen={isOpen} onClose={close} title="Type a list" width="640px">
      {!items ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: spacing.md }}>
          <label htmlFor="typed-list" style={{ fontSize: '14px', fontWeight: 600, color: colors.textPrimary }}>One item per line</label>
          <textarea id="typed-list" rows={8} value={text} onChange={(e) => setText(e.target.value)}
            placeholder="2 milk
eggs
spinach" style={{ ...inputStyle, fontFamily: 'inherit', resize: 'vertical' }} />
          <button type="button" disabled={busy || lines.length === 0} onClick={() => void check()}
            style={{ alignSelf: 'flex-end', minHeight: '44px', padding: '0 20px', borderRadius: '22px', border: 'none',
              background: colors.primary, color: colors.onPrimary, fontWeight: 700, cursor: busy || !lines.length ? 'not-allowed' : 'pointer',
              opacity: busy || !lines.length ? 0.6 : 1 }}>
            Check these
          </button>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: spacing.md }}>
          <ReviewStep items={items} visibleItems={visible} colors={colors} isDark={isDark}
            borderColor={colors.border} inputStyle={inputStyle} selectStyle={inputStyle}
            updateItem={(idx, patch) => setItems((prev) => (prev ?? []).map((it, i) => (i === idx ? { ...it, ...patch } : it)))}
            wrongItemsChecked={wrong} setWrongItemsChecked={setWrong} />
          <button type="button" disabled={busy || visible.length === 0} onClick={() => void add()}
            style={{ minHeight: '48px', borderRadius: '24px', border: 'none', background: colors.primary, color: colors.onPrimary,
              fontWeight: 700, fontSize: '15px', cursor: 'pointer', opacity: busy ? 0.6 : 1 }}>
            {(visible.length === 1 ? `Looks right, add ${visible.length} item` : `Looks right, add ${visible.length} items`)}
          </button>
        </div>
      )}
      {error && <p role="alert" style={{ margin: `${spacing.sm} 0 0`, color: colors.danger, fontSize: '13px' }}>{error}</p>}
    </Modal>
  );
}
