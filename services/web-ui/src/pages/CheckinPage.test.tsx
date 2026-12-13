import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ThemeProvider } from '../context/ThemeContext';
import { PreferencesProvider } from '../preferences/PreferencesContext';

vi.mock('../components/Toast', () => ({ useToast: () => ({ success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() }) }));
vi.mock('../api', () => ({ getCheckin: vi.fn(), answerCheckin: vi.fn() }));

import { getCheckin, answerCheckin } from '../api';
import { CheckinPage } from './CheckinPage';

const item = (id: number, name: string, days_past: number, quantity = 1) =>
  ({ id, name, quantity, location: 'Fridge', category: 'Dairy', expiry_date: '2026-10-20', days_past, image_url: null });
const show = () => render(<MemoryRouter><PreferencesProvider><ThemeProvider><CheckinPage /></ThemeProvider></PreferencesProvider></MemoryRouter>);

describe('CheckinPage (research wave 1)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (getCheckin as ReturnType<typeof vi.fn>).mockResolvedValue({ count: 3, items: [item(1, 'Spinach', 2), item(2, 'Avocados', 1, 3), item(3, 'Bread', 4)] });
    (answerCheckin as ReturnType<typeof vi.fn>).mockResolvedValue({});
  });

  it('shows one item at a time, with the count, the date and what is up next', async () => {
    show();
    expect(await screen.findByRole('heading', { name: '3 things to check in on' })).toBeInTheDocument();
    expect(screen.getByText('Spinach', { selector: '#checkin-name' })).toBeInTheDocument();
    expect(screen.getByText(/date was 2 days ago/)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Up next' })).toBeInTheDocument();
  });

  it('one tap answers and brings up the next card; done items are listed', async () => {
    show();
    fireEvent.click(await screen.findByRole('button', { name: /Used it/ }));
    await waitFor(() => expect(answerCheckin).toHaveBeenCalledWith(1, 'used', undefined));
    expect(await screen.findByText('Avocados', { selector: '#checkin-name' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Used them/ })).toBeInTheDocument();     // three avocados
    expect(screen.getByRole('button', { name: 'Some of each' })).toBeInTheDocument();
    expect(screen.getByText('used')).toBeInTheDocument();
  });

  it('keys U, T and S answer, and Still good can move the date', async () => {
    show();
    await screen.findByText('Spinach', { selector: '#checkin-name' });
    fireEvent.keyDown(window, { key: 't' });
    await waitFor(() => expect(answerCheckin).toHaveBeenCalledWith(1, 'tossed', undefined));
    await screen.findByText('Avocados', { selector: '#checkin-name' });
    fireEvent.click(screen.getByRole('button', { name: 'Still good' }));
    fireEvent.click(screen.getByRole('button', { name: 'In a week' }));
    await waitFor(() => expect(answerCheckin).toHaveBeenLastCalledWith(2, 'kept', expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/)));
    await screen.findByText('Bread', { selector: '#checkin-name' });
    fireEvent.keyDown(window, { key: 's' });
    await waitFor(() => expect(answerCheckin).toHaveBeenLastCalledWith(3, 'skipped', undefined));
    expect(await screen.findByRole('heading', { name: 'All checked in' })).toBeInTheDocument();
  });

  it('with nothing past its date it says so', async () => {
    (getCheckin as ReturnType<typeof vi.fn>).mockResolvedValue({ count: 0, items: [] });
    show();
    expect(await screen.findByRole('heading', { name: 'Nothing to check in on', level: 1 })).toBeInTheDocument();
  });
  it('a use-by item is never "still good" (research wave 4)', async () => {
    (getCheckin as ReturnType<typeof vi.fn>).mockResolvedValue({ count: 1, items: [{ ...item(9, 'Chicken thighs', 1), date_kind: 'use_by' }] });
    show();
    await screen.findByText('Chicken thighs', { selector: '#checkin-name' });
    expect(screen.getByTestId('checkin-use-by')).toHaveTextContent('use-by date has passed');
    expect(screen.queryByRole('button', { name: 'Still good' })).toBeNull();
    expect(screen.getByRole('button', { name: /Tossed it/ })).toBeInTheDocument();
  });
});
