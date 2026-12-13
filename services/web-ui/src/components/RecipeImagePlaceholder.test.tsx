import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ThemeProvider } from '../context/ThemeContext';
import RecipeImagePlaceholder, { placeholderLook } from './RecipeImagePlaceholder';

describe('RecipeImagePlaceholder (audit N-07)', () => {
  it('gives the same recipe the same hue every time, and its first letter', () => {
    const a = placeholderLook('Lentil soup');
    expect(a).toEqual(placeholderLook('Lentil soup'));
    expect(a?.initial).toBe('L');
    expect(placeholderLook('  ñoquis')?.initial).toBe('Ñ');
  });

  it('spreads different recipes over several hues', () => {
    const names = ['Lentil soup', 'Banana bread', 'Chicken curry', 'Greek salad', 'Pad thai', 'Shakshuka', 'Risotto', 'Tacos'];
    expect(new Set(names.map((n) => placeholderLook(n)?.hue)).size).toBeGreaterThan(2);
  });

  it('falls back to the utensil tile without a usable name', () => {
    expect(placeholderLook('')).toBeNull();
    expect(placeholderLook('  ')).toBeNull();
    render(<ThemeProvider><RecipeImagePlaceholder /></ThemeProvider>);
    expect(screen.queryByTestId('recipe-placeholder-initial')).toBeNull();
  });

  it('shows the initial for a named recipe, hidden from screen readers', () => {
    render(<ThemeProvider><RecipeImagePlaceholder name="Banana bread" /></ThemeProvider>);
    const tile = screen.getByTestId('recipe-placeholder-initial');
    expect(tile.textContent).toBe('B');
    expect(tile.getAttribute('aria-hidden')).toBe('true');
  });
});
