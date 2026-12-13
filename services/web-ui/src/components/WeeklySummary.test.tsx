import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ThemeProvider } from '../context/ThemeContext';
import { PreferencesProvider } from '../preferences/PreferencesContext';

vi.mock('./Toast', () => ({ useToast: () => ({ success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() }) }));
vi.mock('../api', () => ({ getCheckinWeek: vi.fn() }));

import { getCheckinWeek } from '../api';
import { WeeklySummary } from './WeeklySummary';

const WEEK = { week_start: '2026-10-19', used: 14, used_checkin: 9, cooked: 5, lost: 3, base: 17, enabled: true };
const show = () => render(<MemoryRouter><PreferencesProvider><ThemeProvider><WeeklySummary /></ThemeProvider></PreferencesProvider></MemoryRouter>);
const week = getCheckinWeek as ReturnType<typeof vi.fn>;

describe('WeeklySummary (research wave 2, roadmap 5e)', () => {
  beforeEach(() => { vi.clearAllMocks(); localStorage.clear(); });

  it('puts the wins first and lost to waste last, in counts only', async () => {
    week.mockResolvedValue(WEEK);
    show();
    expect(await screen.findByText('14 things used in time')).toBeInTheDocument();
    expect(screen.getByText('From the 17 things you checked in on or cooked with')).toBeInTheDocument();
    const text = screen.getByRole('region').textContent ?? '';
    expect(text.indexOf('used from your check-in')).toBeLessThan(text.indexOf('lost to waste'));
    expect(text).toContain('used in cooking');
    expect(text.indexOf('used in cooking')).toBeLessThan(text.indexOf('lost to waste'));
    expect(screen.getByRole('link', { name: 'Cooking from your meal plan counts too' })).toHaveAttribute('href', '/meal-plan');
    expect(text).not.toMatch(/\$|saved/i);
  });

  it('shows nothing for an empty week, when switched off, or when the lookup fails', async () => {
    week.mockResolvedValue({ ...WEEK, base: 0, used: 0, used_checkin: 0, cooked: 0, lost: 0 });
    const a = show(); await waitFor(() => expect(week).toHaveBeenCalled()); expect(a.container.textContent).toBe(''); a.unmount();
    week.mockResolvedValue({ ...WEEK, enabled: false });
    const b = show(); await waitFor(() => expect(week).toHaveBeenCalledTimes(2)); expect(b.container.textContent).toBe(''); b.unmount();
    week.mockRejectedValue(new Error('down'));
    const c = show(); await waitFor(() => expect(week).toHaveBeenCalledTimes(3)); expect(c.container.textContent).toBe('');
  });

  it('a zero tile is left out', async () => {
    week.mockResolvedValue({ ...WEEK, cooked: 0, lost: 0, used: 9, base: 9 });
    show();
    await screen.findByText('9 things used in time');
    expect(screen.queryByText('lost to waste')).toBeNull();
    expect(screen.queryByText('used in cooking')).toBeNull();
  });

  it('Hide this hides the card and remembers it in this browser', async () => {
    week.mockResolvedValue(WEEK);
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Hide this' }));
    await waitFor(() => expect(screen.queryByText('14 things used in time')).toBeNull());
    expect(localStorage.getItem('pp_weekly_summary_hidden')).toBe('true');
  });

  it('never lists people: the week is household totals only', async () => {
    week.mockResolvedValue({ ...WEEK, people: [] });
    show();
    await screen.findByText('14 things used in time');
    expect(screen.queryByTestId('week-people')).toBeNull();
  });
});
