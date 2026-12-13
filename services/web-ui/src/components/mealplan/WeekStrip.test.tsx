import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ThemeProvider } from '../../context/ThemeContext';
import { PreferencesProvider } from '../../preferences/PreferencesContext';
import { DRAG_TYPE, encodeDrag, type Ghost } from '../../utils/mealplan';
import type { MealPlanEntry } from '../../mealplanApi';
import { WeekStrip } from './WeekStrip';

const DAYS = Array.from({ length: 7 }, (_, i) => new Date(2026, 9, 12 + i)); // Mon 12 Oct 2026
const meal = (id: string, plan_date: string, slot: MealPlanEntry['slot'] = 'dinner', title = id): MealPlanEntry => ({
  id, plan_date, slot, recipe_id: null, title, servings: 4, notes: null, source: 'manual', cooked_at: null, image_url: null, total_time: null,
});
const ghost = (plan_date: string, title: string): Ghost => ({
  key: `${plan_date}|dinner`, plan_date, slot: 'dinner', index: 0,
  candidates: [{ recipe_id: 'r', community_id: null, from_community: false, title, servings: 4, reasons: [] }],
});

function setup(entries: MealPlanEntry[] = [], ghosts: Ghost[] = [], over: Partial<React.ComponentProps<typeof WeekStrip>> = {}) {
  const h = { onOpen: vi.fn(), onDrop: vi.fn() };
  render(
    <ThemeProvider><PreferencesProvider>
      <WeekStrip days={DAYS} entries={entries} ghosts={ghosts} openIso="2026-10-14" todayIso="2026-10-14" freshDates={new Set()} {...h} {...over} />
    </PreferencesProvider></ThemeProvider>,
  );
  return h;
}
const chip = (day: RegExp) => screen.getByRole('button', { name: day });
const dt = (payload: object | null) => ({ types: payload ? [DRAG_TYPE] : ['text/plain'], getData: () => (payload ? encodeDrag(payload as never) : 'hello'), setData: vi.fn(), dropEffect: '', effectAllowed: '' });

describe('WeekStrip', () => {
  beforeEach(() => { localStorage.clear(); });

  it('renders seven day chips in order, in a group named Week', () => {
    setup();
    expect(screen.getByRole('group', { name: 'Week' })).toBeTruthy();
    const chips = screen.getAllByRole('button');
    expect(chips).toHaveLength(7);
    expect(chips[0].getAttribute('aria-label')).toMatch(/October 12/);
    expect(chips[6].getAttribute('aria-label')).toMatch(/October 18/);
  });

  it('says what each day holds: dinner, +N, idea, meals count, nothing', () => {
    setup(
      [meal('a', '2026-10-12', 'dinner', 'Chili'), meal('b', '2026-10-13', 'dinner', 'Pie'), meal('c', '2026-10-13', 'dinner', 'Soup'), meal('d', '2026-10-15', 'lunch', 'Wrap')],
      [ghost('2026-10-14', 'Spinach pasta')],
    );
    expect(chip(/october 12/i).textContent).toContain('Chili');
    expect(chip(/october 13/i).textContent).toContain('Pie');
    expect(chip(/october 13/i).textContent).toContain('+1');
    expect(chip(/october 14/i).textContent).toContain('Spinach pasta');
    expect(chip(/october 15/i).textContent).toContain('1 meal');
    expect(chip(/october 16/i).textContent).toContain('Nothing planned');
  });

  it('marks the open day with aria-pressed and opens a day on click', () => {
    const h = setup();
    expect(chip(/october 14/i).getAttribute('aria-pressed')).toBe('true');
    expect(chip(/october 15/i).getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(chip(/october 15/i));
    expect(h.onOpen).toHaveBeenCalledWith('2026-10-15');
  });

  it('arrow keys, Home and End move focus along the strip without opening a day', () => {
    const h = setup();
    chip(/october 14/i).focus();
    fireEvent.keyDown(chip(/october 14/i), { key: 'ArrowRight' });
    expect(document.activeElement).toBe(chip(/october 15/i));
    fireEvent.keyDown(chip(/october 15/i), { key: 'ArrowLeft' });
    fireEvent.keyDown(chip(/october 14/i), { key: 'ArrowLeft' });
    expect(document.activeElement).toBe(chip(/october 13/i));
    fireEvent.keyDown(chip(/october 13/i), { key: 'Home' });
    expect(document.activeElement).toBe(chip(/october 12/i));
    fireEvent.keyDown(chip(/october 12/i), { key: 'End' });
    expect(document.activeElement).toBe(chip(/october 18/i));
    expect(h.onOpen).not.toHaveBeenCalled();
  });

  it('dropping a meal on another day moves it there, keeping its own slot', () => {
    const h = setup([meal('a', '2026-10-14', 'lunch', 'Soup')]);
    const payload = { kind: 'entry', id: 'a' };
    fireEvent.dragOver(chip(/october 16/i), { dataTransfer: dt(payload) });
    fireEvent.drop(chip(/october 16/i), { dataTransfer: dt(payload) });
    expect(h.onDrop).toHaveBeenCalledWith(payload, '2026-10-16', 'lunch');
  });

  it('dropping a meal on its own day does nothing', () => {
    const h = setup([meal('a', '2026-10-14', 'dinner', 'Chili')]);
    fireEvent.drop(chip(/october 14/i), { dataTransfer: dt({ kind: 'entry', id: 'a' }) });
    expect(h.onDrop).not.toHaveBeenCalled();
  });

  it('dropping a recipe idea adds it as dinner', () => {
    const h = setup();
    const payload = { kind: 'recipe', recipe_id: 'r1', title: 'Pie', servings: 4 };
    fireEvent.drop(chip(/october 17/i), { dataTransfer: dt(payload) });
    expect(h.onDrop).toHaveBeenCalledWith(payload, '2026-10-17', 'dinner');
  });

  it('ignores a drag that is not ours', () => {
    const h = setup();
    fireEvent.dragOver(chip(/october 16/i), { dataTransfer: dt(null) });
    fireEvent.drop(chip(/october 16/i), { dataTransfer: dt(null) });
    expect(h.onDrop).not.toHaveBeenCalled();
  });

  it('a day in freshDates pulses', () => {
    setup([], [], { freshDates: new Set(['2026-10-16']) });
    expect(chip(/october 16/i).className).toContain('pp-day-warm');
    expect(chip(/october 15/i).className).not.toContain('pp-day-warm');
  });
});
