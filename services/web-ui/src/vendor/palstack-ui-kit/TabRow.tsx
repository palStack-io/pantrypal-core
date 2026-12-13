// TabRow: a row of tabs across the top of a page's content, for pages with more sections than fit (Settings).
// The row scrolls sideways when it must, with a fade on whichever edge hides more tabs (design standard: "scrolling
// chip/tab rows get an edge fade"), and the chosen tab is scrolled into view. ARIA tabs pattern with automatic
// activation: arrows, Home and End move and choose; only the chosen tab is in the Tab order.
// No words, colours or product names in here: the host passes every string and styles through --ui-* variables.
import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';

export interface TabItem {
  /** Stable key; also the suffix of the tab's and its panel's ids. */
  id: string;
  label: string;
  icon?: ReactNode;
}

export interface TabRowProps {
  tabs: TabItem[];
  /** The chosen tab's id. */
  value: string;
  onChange: (id: string) => void;
  /** Accessible name of the row, for example "Settings sections". */
  label: string;
  /** Prefix for ids, so the host's panel can point back: see tabPanelProps. Default "ui-tabs". */
  idPrefix?: string;
  className?: string;
}

export const tabId = (prefix: string, id: string) => `${prefix}-tab-${id}`;
export const panelId = (prefix: string, id: string) => `${prefix}-panel-${id}`;

/** Spread on the element that holds the chosen tab's content. */
export function tabPanelProps(value: string, idPrefix = 'ui-tabs') {
  return { role: 'tabpanel' as const, id: panelId(idPrefix, value), 'aria-labelledby': tabId(idPrefix, value), tabIndex: 0 };
}

export function TabRow({ tabs, value, onChange, label, idPrefix = 'ui-tabs', className }: TabRowProps) {
  const listRef = useRef<HTMLDivElement>(null);
  const [fade, setFade] = useState({ start: false, end: false });

  const measure = useCallback(() => {
    const el = listRef.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    setFade({ start: el.scrollLeft > 1, end: max - el.scrollLeft > 1 });
  }, []);

  useEffect(() => {
    measure();
    const el = listRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [measure, tabs.length]);

  // Keep the chosen tab in view (a deep link to the last section must not leave it hidden past the edge).
  useEffect(() => {
    const el = listRef.current?.querySelector<HTMLElement>('[aria-selected="true"]');
    el?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }, [value]);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const i = tabs.findIndex((t) => t.id === value);
    let next = -1;
    if (e.key === 'ArrowRight') next = (i + 1) % tabs.length;
    else if (e.key === 'ArrowLeft') next = (i - 1 + tabs.length) % tabs.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = tabs.length - 1;
    if (next < 0) return;
    e.preventDefault();
    const id = tabs[next].id;
    onChange(id);
    document.getElementById(tabId(idPrefix, id))?.focus();
  };

  return (
    <div className={['ui-tabs', className].filter(Boolean).join(' ')} data-piece="tab-row"
      data-fade-start={fade.start || undefined} data-fade-end={fade.end || undefined}>
      <div ref={listRef} className="ui-tabs-list" role="tablist" aria-label={label} onScroll={measure} onKeyDown={onKeyDown}>
        {tabs.map((t) => {
          const on = t.id === value;
          return (
            <button key={t.id} type="button" role="tab" id={tabId(idPrefix, t.id)} aria-selected={on}
              aria-controls={panelId(idPrefix, t.id)} tabIndex={on ? 0 : -1} className="ui-tab" data-tab={t.id}
              onClick={() => onChange(t.id)}>
              {t.icon && <span className="ui-tab-icon" aria-hidden="true">{t.icon}</span>}
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
