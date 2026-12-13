import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ThemeProvider } from '../context/ThemeContext';
import { PreferencesProvider } from '../preferences/PreferencesContext';
import { ItemCard } from './ItemCard';
import type { Item } from '../types';

// Local noon on 2026-11-29 (a Sunday), so date maths never straddles midnight.
const NOW = new Date(2026, 10, 29, 12, 0, 0);
const dayOffset = (n: number) => {
  const d = new Date(2026, 10, 29 + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const card = (extra: Partial<Item>, handlers: { onEdit?: () => void; onOpen?: () => void; onSelect?: () => void } = {}, hidePlace = false) => {
  const item: Item = { id: 1, name: 'Milk', quantity: 2, category: 'Dairy', location: 'Fridge', ...extra };
  const { container } = render(
    <MemoryRouter><PreferencesProvider><ThemeProvider>
      <ItemCard item={item} onEdit={handlers.onEdit ?? (() => {})} onOpen={handlers.onOpen} onDelete={() => {}} onSelect={handlers.onSelect} hidePlace={hidePlace} />
    </ThemeProvider></PreferencesProvider></MemoryRouter>,
  );
  return { container, text: container.textContent ?? '' };
};

describe('ItemCard, option E (2026-11-29)', () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(NOW); });
  afterEach(() => vi.useRealTimers());

  it('a near best-before date: tag in days and "At its best until <weekday>"', () => {
    const { text } = card({ expiry_date: dayOffset(3) });
    expect(text).toMatch(/3\s*days/);
    expect(text).toContain('At its best until Wednesday.');
  });

  it('a use-by date says "Use by", and on the day "Use it today"', () => {
    expect(card({ expiry_date: dayOffset(2), date_kind: 'use_by' }).text).toContain('Use by Tuesday.');
    expect(card({ expiry_date: dayOffset(0), date_kind: 'use_by' }).text).toContain('Use it today.');
  });

  it('an estimated date says "about"', () => {
    expect(card({ expiry_date: dayOffset(4), date_source: 'estimate' }).text).toContain('At its best until about Thursday.');
  });

  it('today has no stray number', () => {
    const { text } = card({ expiry_date: dayOffset(0) });
    expect(text).toContain('Today');
    expect(text).not.toMatch(/0\s*Today/);
  });

  it('a passed date: the voice line and the Check it link to the check-in', () => {
    const { text, container } = card({ expiry_date: dayOffset(-2) });
    expect(text).toContain('The date passed 2 days ago. Worth a check.');
    expect(container.querySelector('a[href="/check-in"]')?.textContent).toBe('Check it');
  });

  it('a fresh item: a quiet tag, no line; far dates in months and years', () => {
    expect(card({ expiry_date: dayOffset(20) }).text).toMatch(/2\s*weeks/);
    expect(card({ expiry_date: dayOffset(400) }).text).toMatch(/13\s*months/);
    expect(card({ expiry_date: dayOffset(800) }).text).toMatch(/2\s*years/);
    expect(card({ expiry_date: dayOffset(20) }).text).not.toContain('At its best');
  });

  it('no date says so', () => {
    expect(card({ expiry_date: null }).text).toContain('No expiry date');
  });

  it('the picture: own photo first, then the shipped one, none means the category icon', () => {
    expect(card({ image_url: '/mine.jpg', picture_key: 'milk' }).container.querySelector('img')?.getAttribute('src')).toBe('/mine.jpg');
    expect(card({ picture_key: 'milk' }).container.querySelector('img')?.getAttribute('src')).toMatch(/^\/pictures\/v1\/(cream|tint)\/milk\.webp$/);
    expect(card({}).container.querySelector('img')).toBeNull();
  });

  it('gives its picture no view-transition name, so opening a sheet does not lift every picture over it (2026-12-08)', () => {
    const img = card({ picture_key: 'milk' }).container.querySelector('img')!;
    expect(img.style.getPropertyValue('view-transition-name')).toBe('');
    expect(img.getAttribute('style') ?? '').not.toMatch(/view-transition/);
  });

  it('clicking the card opens the item; only the checkbox selects (polish audit #12)', () => {
    const onEdit = vi.fn(); const onSelect = vi.fn();
    const { container } = card({ expiry_date: dayOffset(20) }, { onEdit, onSelect });
    fireEvent.click(container.querySelector('article')!);
    expect(onEdit).toHaveBeenCalledTimes(1);
    expect(onSelect).not.toHaveBeenCalled();
    fireEvent.click(container.querySelector('[role="checkbox"]')!);
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onEdit).toHaveBeenCalledTimes(1);
  });

  it('a card click opens the item page when there is one; the menu still edits (2026-12-08)', () => {
    const onEdit = vi.fn(); const onOpen = vi.fn();
    const { container } = card({ expiry_date: dayOffset(20) }, { onEdit, onOpen });
    fireEvent.click(container.querySelector('article')!);
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(onEdit).not.toHaveBeenCalled();
  });

  it('opened and frozen dates show under the name', () => {
    expect(card({ expiry_date: dayOffset(20), opened_on: dayOffset(-3) }).text).toContain('Opened Nov 26');
  });

  it('option A (2026-12-03): place, count and note are one line under the name, nothing over the picture but the days', () => {
    const { container } = card({ expiry_date: dayOffset(3), notes: 'Oat' });
    expect(container.querySelector('[data-testid="card-meta"]')?.textContent).toBe('Fridge · ×2 · Oat');
    const stage = container.querySelector('.pp-card-stage')!;
    expect(stage.textContent).not.toContain('Fridge');
    expect(stage.textContent).not.toContain('×');
  });

  it('grouped by place, the line leaves the place out; no note means place and count only', () => {
    expect(card({}).container.querySelector('[data-testid="card-meta"]')?.textContent).toBe('Fridge · ×2');
    expect(card({ notes: 'Oat' }, {}, true).container.querySelector('[data-testid="card-meta"]')?.textContent).toBe('×2 · Oat');
  });
});
