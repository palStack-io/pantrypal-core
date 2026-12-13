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

  it('From a link appears when the server says url_import, and shows the parser 422 as it was said', async () => {
    const spy = vi.spyOn(await import('../../api'), 'importRecipeFromUrl').mockRejectedValue({
      isAxiosError: true, response: { status: 422, data: { detail: 'We could not read a recipe on that page. You can add it by hand.' } },
    });
    render(<AddRecipeFlow colors={colors} features={{ recipe_management: true, url_import: true }} onClose={vi.fn()} onSaved={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /From a link/ }));
    fireEvent.change(screen.getByLabelText('Recipe URL'), { target: { value: 'https://example.com/post' } });
    fireEvent.click(screen.getByRole('button', { name: 'Fetch' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('You can add it by hand.');
    expect(screen.queryByText(/AI credit|TikTok/)).toBeNull();
    spy.mockRestore();
  });

  it('a link that reads opens the editor on its draft', async () => {
    const spy = vi.spyOn(await import('../../api'), 'importRecipeFromUrl').mockResolvedValue({
      draft: { name: 'Lentil soup', ingredients: ['1 cup lentils'], instructions: ['Simmer.'], site_name: 'Example' }, confirmed: false,
    });
    render(<AddRecipeFlow colors={colors} features={{ recipe_management: true, url_import: true }} onClose={vi.fn()} onSaved={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /From a link/ }));
    fireEvent.change(screen.getByLabelText('Recipe URL'), { target: { value: 'https://example.com/soup' } });
    fireEvent.click(screen.getByRole('button', { name: 'Fetch' }));
    expect(await screen.findByDisplayValue('Lentil soup')).toBeInTheDocument();
    expect(screen.getByText(/From a link/)).toBeInTheDocument();
    spy.mockRestore();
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
