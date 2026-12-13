import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { ThemeProvider } from '../../context/ThemeContext';
import { PreferencesProvider } from '../../preferences/PreferencesContext';
import type { Ghost } from '../../utils/mealplan';
import type { SuggestedPlan } from '../../mealplanApi';
import { IdeaReview } from './IdeaReview';

const ghost = (plan_date: string, title: string, over: Partial<Ghost> = {}, uses: string[] = []): Ghost => ({
  key: `${plan_date}|dinner`, plan_date, slot: 'dinner', index: 0,
  candidates: [{ recipe_id: 'r', community_id: null, from_community: false, title, servings: 4, reasons: uses.map((item) => ({ item, expires_on: '2026-10-20' })) }],
  ...over,
});
const plan = (key: SuggestedPlan['key'], title: string) => ({ key, title, summary: '', entries: [], gaps: [], saves: [], saved_count: 0 }) as SuggestedPlan;

function setup(ghosts: Ghost[], over: Partial<React.ComponentProps<typeof IdeaReview>> = {}) {
  const h = { onStrategy: vi.fn(), onKeep: vi.fn(), onSwap: vi.fn(), onDismiss: vi.fn(), onKeepAll: vi.fn(), onClear: vi.fn() };
  render(
    <ThemeProvider><PreferencesProvider>
      <IdeaReview ghosts={ghosts} plans={[plan('use_it_up', 'Use it up')]} strategy="use_it_up" busy={false} {...h} {...over} />
    </PreferencesProvider></ThemeProvider>,
  );
  return h;
}

describe('IdeaReview', () => {
  beforeEach(() => { localStorage.clear(); });

  it('titles the list with the idea count and sorts rows by day', () => {
    setup([ghost('2026-10-21', 'Wed pasta'), ghost('2026-10-19', 'Mon bake'), ghost('2026-10-20', 'Tue chili')]);
    expect(screen.getByRole('region', { name: /ideas for your week/i })).toBeTruthy();
    expect(screen.getByText('3 ideas for your week')).toBeTruthy();
    const titles = screen.getAllByTestId('idea-row').map((r) => within(r).getByTestId('idea-title').textContent);
    expect(titles).toEqual(['Mon bake', 'Tue chili', 'Wed pasta']);
  });

  it('shows the reason in plain words', () => {
    setup([ghost('2026-10-19', 'Spinach pie', {}, ['Spinach']), ghost('2026-10-20', 'Plain idea')]);
    const rows = screen.getAllByTestId('idea-row');
    expect(rows[0].textContent).toContain('uses Spinach');
    expect(rows[1].textContent).toContain('an idea for this slot');
  });

  it('Keep, Swap and dismiss report the idea key', () => {
    const swappable = ghost('2026-10-19', 'Bake', {
      candidates: [
        { recipe_id: 'r', community_id: null, from_community: false, title: 'Bake', servings: 4, reasons: [] },
        { recipe_id: 'r2', community_id: null, from_community: false, title: 'Soup', servings: 4, reasons: [] },
      ],
    });
    const h = setup([swappable]);
    fireEvent.click(screen.getByRole('button', { name: /^keep bake/i }));
    fireEvent.click(screen.getByRole('button', { name: /swap bake/i }));
    fireEvent.click(screen.getByRole('button', { name: /dismiss bake/i }));
    expect(h.onKeep).toHaveBeenCalledWith('2026-10-19|dinner');
    expect(h.onSwap).toHaveBeenCalledWith('2026-10-19|dinner');
    expect(h.onDismiss).toHaveBeenCalledWith('2026-10-19|dinner');
  });

  it('has no Swap when there is only one candidate', () => {
    setup([ghost('2026-10-19', 'Bake')]);
    expect(screen.queryByRole('button', { name: /swap/i })).toBeNull();
  });

  it('Keep all and Clear sit in the header and report', () => {
    const h = setup([ghost('2026-10-19', 'Bake')]);
    fireEvent.click(screen.getByRole('button', { name: 'Keep all' }));
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    expect(h.onKeepAll).toHaveBeenCalled();
    expect(h.onClear).toHaveBeenCalled();
  });

  it('Keep all is disabled while busy, and Clear too', () => {
    setup([ghost('2026-10-19', 'Bake')], { busy: true });
    expect((screen.getByRole('button', { name: 'Keep all' }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: 'Clear' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('shows the plan-style select only with more than one plan, and reports a change', () => {
    const h = setup([ghost('2026-10-19', 'Bake')], { plans: [plan('use_it_up', 'Use it up'), plan('balanced', 'Balanced')] });
    fireEvent.change(screen.getByRole('combobox', { name: /plan style/i }), { target: { value: 'balanced' } });
    expect(h.onStrategy).toHaveBeenCalledWith('balanced');
  });

  it('no select with a single plan', () => {
    setup([ghost('2026-10-19', 'Bake')]);
    expect(screen.queryByRole('combobox')).toBeNull();
  });

  it('a non-dinner idea names its meal', () => {
    setup([ghost('2026-10-19', 'Oats', { key: '2026-10-19|breakfast', slot: 'breakfast' })]);
    expect(screen.getByTestId('idea-row').textContent).toContain('Breakfast');
  });
});
