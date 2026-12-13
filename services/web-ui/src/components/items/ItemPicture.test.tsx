import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { ThemeProvider } from '../../context/ThemeContext';
import { PreferencesProvider } from '../../preferences/PreferencesContext';
import { ToastProvider } from '../Toast';

vi.mock('../../api', () => ({
  uploadItemPhoto: vi.fn(), removeItemPhoto: vi.fn(), reportItemPicture: vi.fn(), showItemPictureAgain: vi.fn(),
}));
import { uploadItemPhoto, reportItemPicture, showItemPictureAgain } from '../../api';
import ItemPicture from './ItemPicture';
import type { Item } from '../../types';

const base: Item = { id: 7, name: 'Smoked paprika', quantity: 1, category: 'Spices', picture_key: 'smoked_paprika' };
const wrap = (item: Item, onChanged = vi.fn()) => ({ onChanged, ...render(
  <PreferencesProvider><ThemeProvider><ToastProvider><ItemPicture item={item} onChanged={onChanged} /></ToastProvider></ThemeProvider></PreferencesProvider>) });

describe('ItemPicture (edit sheet, 2026-11-29)', () => {
  beforeEach(() => vi.clearAllMocks());

  it('shows our picture and offers Add a photo and Wrong picture', () => {
    const { container } = wrap(base);
    expect(container.querySelector('img')?.getAttribute('src')).toMatch(/smoked_paprika\.webp$/);
    expect(screen.getByText('Our picture')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Add a photo/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Wrong picture/ })).toBeTruthy();
  });

  it('Wrong picture asks why, reports, and hands back the item', async () => {
    const after = { ...base, picture_key: null, picture_hidden: true };
    (reportItemPicture as ReturnType<typeof vi.fn>).mockResolvedValue(after);
    const { onChanged } = wrap(base);
    fireEvent.click(screen.getByRole('button', { name: /Wrong picture/ }));
    fireEvent.click(screen.getByRole('button', { name: /not this item/ }));
    await waitFor(() => expect(reportItemPicture).toHaveBeenCalledWith(7, 'not_this_item'));
    expect(onChanged).toHaveBeenCalledWith(after);
  });

  it('a hidden picture can be shown again', async () => {
    (showItemPictureAgain as ReturnType<typeof vi.fn>).mockResolvedValue(base);
    wrap({ ...base, picture_key: null, picture_hidden: true });
    expect(screen.getByText('Hidden on this item')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Show our picture again/ }));
    await waitFor(() => expect(showItemPictureAgain).toHaveBeenCalledWith(7));
  });

  it('a chosen photo uploads, and an own photo can be removed', async () => {
    (uploadItemPhoto as ReturnType<typeof vi.fn>).mockResolvedValue({ ...base, image_url: '/api/images/item/7?v=1' });
    const { container } = wrap(base);
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    expect(input.getAttribute('capture')).toBe('environment');
    const f = new File(['x'], 'p.jpg', { type: 'image/jpeg' });
    fireEvent.change(input, { target: { files: [f] } });
    await waitFor(() => expect(uploadItemPhoto).toHaveBeenCalledWith(7, f));
  });

  it('an own photo says so and offers Remove', () => {
    wrap({ ...base, image_url: '/api/images/item/7?v=1' });
    expect(screen.getByText('Your photo')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Remove my photo/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Wrong picture/ })).toBeNull();
  });
});
