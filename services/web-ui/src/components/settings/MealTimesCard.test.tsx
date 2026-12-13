import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { ThemeProvider } from '../../context/ThemeContext';
import { PreferencesProvider } from '../../preferences/PreferencesContext';

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() }));
vi.mock('../Toast', () => ({ useToast: () => toast }));
const api = vi.hoisted(() => ({ getMealTimes: vi.fn(), setMealTimes: vi.fn() }));
vi.mock('../../mealplanApi', async (orig) => ({ ...(await orig<typeof import('../../mealplanApi')>()), ...api }));

import { MealTimesCard } from './MealTimesCard';

const DEFAULTS = { breakfast: '08:00', lunch: '12:30', dinner: '18:30', snack: '15:30' };
const mount = () => render(<ThemeProvider><PreferencesProvider><MealTimesCard /></PreferencesProvider></ThemeProvider>);

describe('MealTimesCard', () => {
  beforeEach(async () => { vi.clearAllMocks(); localStorage.clear(); });

  it('shows the pantry times and saves a change', async () => {
    api.getMealTimes.mockResolvedValue(DEFAULTS);
    api.setMealTimes.mockResolvedValue({ ...DEFAULTS, dinner: '19:15' });
    mount();
    const dinner = (await screen.findByLabelText('Dinner')) as HTMLInputElement;
    expect(dinner.value).toBe('18:30');
    fireEvent.change(dinner, { target: { value: '19:15' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save times' }));
    await waitFor(() => expect(api.setMealTimes).toHaveBeenCalledWith({ ...DEFAULTS, dinner: '19:15' }));
    expect(toast.success).toHaveBeenCalled();
  });

  it('says so kindly when the server refuses', async () => {
    api.getMealTimes.mockResolvedValue(DEFAULTS);
    api.setMealTimes.mockRejectedValue(new Error('403'));
    mount();
    await screen.findByLabelText('Dinner');
    fireEvent.click(screen.getByRole('button', { name: 'Save times' }));
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
  });

  it('renders nothing when the times cannot be loaded (for example on a core server)', async () => {
    api.getMealTimes.mockRejectedValue(new Error('404'));
    const { container } = mount();
    await waitFor(() => expect(api.getMealTimes).toHaveBeenCalled());
    expect(container.textContent).toBe('');
  });
});
