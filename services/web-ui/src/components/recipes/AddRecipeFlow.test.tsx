import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { getColors } from '../../colors';
import { AddRecipeFlow } from './AddRecipeFlow';

const colors = getColors(false, false);

describe('AddRecipeFlow (Core)', () => {
  it('offers no AI or community step', () => {
    render(<AddRecipeFlow colors={colors} features={{ recipe_management: true, url_import: false }} onClose={vi.fn()} onSaved={vi.fn()} />);
    expect(screen.getByRole('button', { name: /Type it in/ })).toBeInTheDocument();
    for (const gone of [/Find me a recipe/, /From a photo/, /AI credits/, /Community/, /See the plans/, /Personal and up/]) {
      expect(screen.queryByText(gone)).toBeNull();
    }
  });

  it('Type it in opens the editor on an empty draft', () => {
    render(<AddRecipeFlow colors={colors} features={{ recipe_management: true }} onClose={vi.fn()} onSaved={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /Type it in/ }));
    expect(screen.getByText('Typed by hand')).toBeInTheDocument();
    expect(screen.queryByText(/didn.t come through right/)).toBeNull(); // no AI feedback in Core
  });

  it('says so when the server switches adding off', () => {
    render(<AddRecipeFlow colors={colors} features={{ recipe_management: false }} onClose={vi.fn()} onSaved={vi.fn()} />);
    expect(screen.getByText(/switched off/)).toBeInTheDocument();
  });
});
