import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ThemeProvider } from '../../context/ThemeContext';
import { PreferencesProvider } from '../../preferences/PreferencesContext';
import { PlanBanner } from './PlanBanner';

function setup(over: Partial<React.ComponentProps<typeof PlanBanner>> = {}) {
  const h = { onReview: vi.fn() };
  const { container } = render(
    <ThemeProvider><PreferencesProvider>
      <PlanBanner ideas={0} gaps={0} reviewing={false} busy={false} {...h} {...over} />
    </PreferencesProvider></ThemeProvider>,
  );
  return { h, container };
}

describe('PlanBanner', () => {
  beforeEach(() => { localStorage.clear(); });

  it('renders nothing with no ideas and no gaps', () => {
    const { container } = setup();
    expect(container.textContent).toBe('');
  });

  it('says how many ideas are waiting and offers Review', () => {
    const { h } = setup({ ideas: 3 });
    expect(screen.getByText('3 ideas waiting')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Review' }));
    expect(h.onReview).toHaveBeenCalled();
  });

  it('has no waiting bar while the review list is showing', () => {
    setup({ ideas: 3, reviewing: true });
    expect(screen.queryByText(/waiting/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Review' })).toBeNull();
  });

  it('says what to do about open slots, and offers no AI', () => {
    setup({ gaps: 2 });
    expect(screen.getByText(/No recipe of yours fits; add one by hand or from a link/)).toBeInTheDocument();
    expect(screen.queryByText(/AI/)).toBeNull();
  });

  it('says no ideas fit when there are only gaps', () => {
    setup({ gaps: 2 });
    expect(screen.getByText('No ideas fit your open slots')).toBeTruthy();
  });
});
