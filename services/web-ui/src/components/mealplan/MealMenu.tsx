import { useEffect, useRef, useState } from 'react';
import { MoreHorizontal } from 'lucide-react';
import { useTheme } from '../../context/ThemeContext';
import { getColors, borderRadius } from '../../colors';

export interface MealMenuItem {
  key: string;
  label: string;
  ariaLabel: string;
  onSelect: () => void;
}

interface Props {
  /** The trigger's accessible name, for example "More actions for Chili". */
  label: string;
  items: MealMenuItem[];
}

/**
 * A small menu behind a "..." button. Escape closes it and returns focus to the button; arrow keys, Home and
 * End move between items; a click outside closes it.
 */
export function MealMenu({ label, items }: Props) {
  const { isDark, highContrast } = useTheme();
  const colors = getColors(isDark, highContrast);
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);

  useEffect(() => {
    if (!open) return;
    itemRefs.current[0]?.focus();
    const away = (ev: MouseEvent) => { if (root.current && !root.current.contains(ev.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', away);
    return () => document.removeEventListener('mousedown', away);
  }, [open]);

  const focusAt = (i: number) => itemRefs.current[(i + items.length) % items.length]?.focus();
  const current = () => itemRefs.current.findIndex((el) => el === document.activeElement);

  const onKeyDown = (ev: React.KeyboardEvent) => {
    if (ev.key === 'Escape') { ev.preventDefault(); setOpen(false); trigger.current?.focus(); }
    else if (ev.key === 'ArrowDown') { ev.preventDefault(); focusAt(current() + 1); }
    else if (ev.key === 'ArrowUp') { ev.preventDefault(); focusAt(current() - 1); }
    else if (ev.key === 'Home') { ev.preventDefault(); focusAt(0); }
    else if (ev.key === 'End') { ev.preventDefault(); focusAt(items.length - 1); }
  };

  return (
    <div ref={root} style={{ position: 'relative', display: 'inline-block' }}>
      <button ref={trigger} type="button" aria-haspopup="menu" aria-expanded={open} aria-label={label} title={label}
        onClick={() => setOpen((o) => !o)}
        style={{ width: 32, height: 32, border: 'none', background: 'transparent', cursor: 'pointer', padding: 0, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', borderRadius: borderRadius.sm, color: colors.textSecondary }}>
        <MoreHorizontal size={16} aria-hidden="true" />
      </button>
      {open && (
        <div role="menu" aria-label={label} onKeyDown={onKeyDown}
          style={{ position: 'absolute', right: 0, top: 34, zIndex: 20, minWidth: 180, padding: 4, borderRadius: borderRadius.md, background: colors.card, border: `1px solid ${colors.borderDark}`, boxShadow: '0 8px 24px rgba(0,0,0,0.3)', display: 'flex', flexDirection: 'column' }}>
          {items.map((it, i) => (
            <button key={it.key} ref={(el) => { itemRefs.current[i] = el; }} type="button" role="menuitem" aria-label={it.ariaLabel}
              onClick={() => { setOpen(false); it.onSelect(); }}
              style={{ textAlign: 'left', border: 'none', background: 'transparent', color: colors.textPrimary, cursor: 'pointer', padding: '8px 10px', minHeight: 36, borderRadius: borderRadius.sm, font: 'inherit', fontSize: 13 }}>
              {it.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export default MealMenu;
