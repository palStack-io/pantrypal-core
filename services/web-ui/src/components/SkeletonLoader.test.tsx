import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { ThemeProvider } from '../context/ThemeContext';
import { RecipeGridSkeleton, InventorySkeleton } from './SkeletonLoader';

const wrap = (ui: React.ReactNode) => render(<ThemeProvider>{ui}</ThemeProvider>);

describe('skeletons', () => {
  it('RecipeGridSkeleton draws picture cards as a grid, announced as loading', () => {
    const { container } = wrap(<RecipeGridSkeleton count={6} />);
    expect(screen.getByRole('status')).toBeInTheDocument();
    expect(container.querySelectorAll('[data-skeleton-card]').length).toBe(6);
  });

  it('bones shimmer with the sheen, not the old opacity pulse', () => {
    const { container } = wrap(<InventorySkeleton count={1} />);
    const bones = container.querySelectorAll('.pp-sheen');
    expect(bones.length).toBeGreaterThan(0);
    expect(container.innerHTML).not.toContain('skeleton-pulse');
  });
});
