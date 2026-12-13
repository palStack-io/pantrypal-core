import { render } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { PantryShelf } from './PantryShelf';

describe('PantryShelf', () => {
  it('rises into place on the sign-in page when asked (polish wave 2, G3)', () => {
    const { container } = render(<PantryShelf rise />);
    expect(container.firstElementChild).toHaveClass('pp-shelf-in');
  });

  it('stays still by default', () => {
    const { container } = render(<PantryShelf />);
    expect(container.firstElementChild).not.toHaveClass('pp-shelf-in');
    expect(container.firstElementChild!.getAttribute('aria-hidden')).toBe('true');
  });
});
