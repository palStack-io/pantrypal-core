import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ThemeProvider } from '../context/ThemeContext';
import { PreferencesProvider } from '../preferences/PreferencesContext';
import { EvidenceHint } from './EvidenceHint';

const show = (claim = 'tracking') => render(<PreferencesProvider><ThemeProvider><EvidenceHint claim={claim} /></ThemeProvider></PreferencesProvider>);

describe('EvidenceHint (5a)', () => {
  beforeEach(() => { try { window.localStorage.removeItem('pp-evidence-seen:tracking'); } catch { /* none */ } });
  it('opens the first time with the approved words and the source, then stays folded', () => {
    const a = show();
    expect(screen.getByTestId('evidence-tracking')).toHaveAttribute('open');
    expect(screen.getByText(/230 families in Norway/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Svartebekk/ })).toHaveAttribute('href', 'https://doi.org/10.1016/j.clfs.2025.100008');
    fireEvent(screen.getByTestId('evidence-tracking'), new Event('toggle'));
    a.unmount();
    show();
    expect(screen.getByTestId('evidence-tracking')).not.toHaveAttribute('open');
  });
  it('renders nothing for a claim that is not in the file', () => {
    const { container } = show('made-up');
    expect(container.textContent).toBe('');
  });
});
