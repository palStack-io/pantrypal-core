import { render } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { Illustration, ILLUSTRATIONS, type IllustrationName } from './index';
import { EmptyState } from '../EmptyState';
import { ThemeProvider } from '../../context/ThemeContext';

describe('Illustration', () => {
  it.each(ILLUSTRATIONS)('%s draws a decorative svg with one idle part', (name) => {
    const { container } = render(<Illustration name={name as IllustrationName} />);
    const svg = container.querySelector('svg')!;
    expect(svg).not.toBeNull();
    expect(svg.getAttribute('aria-hidden')).toBe('true');
    expect(container.querySelectorAll('.pp-idle').length).toBe(1);
  });

  it('draws at the asked size', () => {
    const { container } = render(<Illustration name="shelf" size={200} />);
    expect(container.querySelector('svg')!.getAttribute('width')).toBe('200');
  });

  it('EmptyState shows the illustration instead of the small icon tile', () => {
    const { container, getByText } = render(<ThemeProvider><EmptyState illustration="bag" title="Your list is empty" /></ThemeProvider>);
    expect(getByText('Your list is empty')).toBeInTheDocument();
    expect(container.querySelector('[data-illustration="bag"]')).not.toBeNull();
  });
});
