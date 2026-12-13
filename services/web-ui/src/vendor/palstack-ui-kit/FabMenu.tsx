// FabMenu: the one floating action of a page. The main button does the common thing at once; when the page has
// other ways to add, a small attached toggle opens them as a menu above the button. One floating control per page,
// never a row of them (design standard: "floating buttons never cover content", "one primary per region").
// No words, colours or product names in here: the host passes every string and styles through --ui-* variables.
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';

export interface FabAction {
  /** Stable key, also written to data-action for tests and walkthroughs. */
  id: string;
  label: string;
  icon?: ReactNode;
  onSelect: () => void;
}

export interface FabMenuProps {
  /** The common action: what the big button does on one press. */
  primary: FabAction;
  /** The other ways. None (or an empty list): a plain floating button, no toggle. */
  actions?: FabAction[];
  /** Accessible name of the toggle, for example "More ways to add". */
  moreLabel: string;
  /** Icon-only main button (the label becomes its accessible name). The host decides when, e.g. on a phone. */
  compact?: boolean;
  /** Extra class on the root, for the host's own positioning. */
  className?: string;
  /** id on the main button, for tours that point at it. */
  primaryId?: string;
}

const Chevron = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="m18 15-6-6-6 6" />
  </svg>
);

export function FabMenu({ primary, actions = [], moreLabel, compact = false, className, primaryId }: FabMenuProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const menuId = useId();
  const hasMenu = actions.length > 0;

  const close = useCallback((refocus: boolean) => {
    setOpen(false);
    if (refocus) toggleRef.current?.focus();
  }, []);

  // Focus the first item when the menu opens (keyboard and pointer alike: a menu takes focus).
  useEffect(() => {
    if (open) itemRefs.current[0]?.focus();
  }, [open]);

  // A press outside closes it without stealing focus back.
  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) close(false);
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open, close]);

  const onMenuKey = (e: React.KeyboardEvent) => {
    const items = itemRefs.current.filter(Boolean) as HTMLButtonElement[];
    const at = items.indexOf(document.activeElement as HTMLButtonElement);
    const go = (i: number) => { e.preventDefault(); items[(i + items.length) % items.length]?.focus(); };
    switch (e.key) {
      case 'Escape': e.preventDefault(); close(true); break;
      case 'ArrowDown': go(at + 1); break;
      case 'ArrowUp': go(at - 1); break;
      case 'Home': go(0); break;
      case 'End': go(items.length - 1); break;
      case 'Tab': close(false); break;
      default: break;
    }
  };

  const pick = (a: FabAction) => { close(false); a.onSelect(); };

  return (
    <div
      ref={rootRef}
      className={['ui-fab', className].filter(Boolean).join(' ')}
      data-piece="fab-menu"
      data-open={open ? 'true' : 'false'}
      data-compact={compact ? 'true' : undefined}
    >
      {hasMenu && (
        <div
          id={menuId}
          role="menu"
          aria-label={moreLabel}
          className="ui-fab-menu"
          hidden={!open}
          onKeyDown={onMenuKey}
        >
          {actions.map((a, i) => (
            <button
              key={a.id}
              ref={(el) => { itemRefs.current[i] = el; }}
              type="button"
              role="menuitem"
              tabIndex={-1}
              data-action={a.id}
              className="ui-fab-item"
              onClick={() => pick(a)}
            >
              {a.icon && <span className="ui-fab-icon" aria-hidden="true">{a.icon}</span>}
              <span>{a.label}</span>
            </button>
          ))}
        </div>
      )}
      <div className="ui-fab-pair">
        <button
          id={primaryId}
          type="button"
          className="ui-fab-main"
          data-action={primary.id}
          aria-label={compact ? primary.label : undefined}
          onClick={() => { if (open) close(false); primary.onSelect(); }}
        >
          {primary.icon && <span className="ui-fab-icon" aria-hidden="true">{primary.icon}</span>}
          {!compact && <span className="ui-fab-text">{primary.label}</span>}
        </button>
        {hasMenu && (
          <button
            ref={toggleRef}
            type="button"
            className="ui-fab-more"
            aria-label={moreLabel}
            aria-haspopup="menu"
            aria-expanded={open}
            aria-controls={menuId}
            onClick={() => setOpen((o) => !o)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); }
              if (e.key === 'Escape' && open) { e.preventDefault(); close(true); }
            }}
          >
            <Chevron />
          </button>
        )}
      </div>
    </div>
  );
}

export default FabMenu;
