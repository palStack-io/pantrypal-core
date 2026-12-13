import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ThemeProvider } from '../context/ThemeContext';
import { CheckinPrompt, snoozeKey } from './CheckinPrompt';

vi.mock('../api', () => ({ getCheckin: vi.fn(() => Promise.resolve({ count: 4, items: [] })) }));

const show = () => render(<ThemeProvider><MemoryRouter><CheckinPrompt /></MemoryRouter></ThemeProvider>);

describe('CheckinPrompt strip', () => {
  beforeEach(() => { localStorage.clear(); });

  it('is one line: the count and a Check in link, no second sentence', async () => {
    show();
    expect(await screen.findByText(/4 things to check in on/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /check in/i })).toHaveAttribute('href', '/check-in');
    expect(screen.queryByText(/One tap each/i)).toBeNull();
  });

  it('"Not today" hides it and remembers today only', async () => {
    show();
    await userEvent.click(await screen.findByRole('button', { name: /not today/i }));
    expect(screen.queryByText(/things to check in on/i)).toBeNull();
    expect(localStorage.getItem(snoozeKey(new Date()))).toBe('1');
  });

  it('comes back the next day', async () => {
    const yesterday = new Date(Date.now() - 86400000);
    localStorage.setItem(snoozeKey(yesterday), '1');
    show();
    await waitFor(() => expect(screen.getByText(/4 things to check in on/i)).toBeInTheDocument());
  });
});
