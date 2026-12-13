import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { ThemeProvider } from '../context/ThemeContext';
import { PalstackFooter } from './PalstackFooter';

describe('PalstackFooter', () => {
  it('says pantryPal is part of palStack.io and links there', () => {
    render(<ThemeProvider><PalstackFooter /></ThemeProvider>);
    expect(screen.getByRole('contentinfo')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /palStack\.io/ })).toHaveAttribute('href', 'https://palstack.io');
  });

  it('links palStack.io, the documentation and the source code (Core: no hosted privacy or support links), each in a new tab', () => {
    render(<ThemeProvider><PalstackFooter /></ThemeProvider>);
    const hrefs = screen.getAllByRole('link').map((a) => a.getAttribute('href'));
    expect(hrefs).toEqual(['https://palstack.io', 'https://palstack.io/pantrypal/docs', 'https://github.com/palStack-io/pantrypal-core']);
    screen.getAllByRole('link').filter((a) => a.getAttribute('href')!.startsWith('https')).forEach((a) => {
      expect(a).toHaveAttribute('target', '_blank');
      expect(a.getAttribute('rel')).toContain('noopener');
    });
  });
});
