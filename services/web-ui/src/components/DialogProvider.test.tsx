import { describe, it, expect } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import { ThemeProvider } from '../context/ThemeContext';
import { PreferencesProvider } from '../preferences/PreferencesContext';
import { DialogProvider, useDialog } from './DialogProvider';

let api: ReturnType<typeof useDialog> | null = null;
function Grab() { api = useDialog(); return null; }
const show = () => render(<PreferencesProvider><ThemeProvider><DialogProvider><Grab /></DialogProvider></ThemeProvider></PreferencesProvider>);

describe('confirm dialog icon (design pass 2026-12-03)', () => {
  it('draws a line icon once, never the emoji', async () => {
    show();
    await act(async () => { void api!.confirm('Gone for good.', { title: 'Delete it?', icon: '🗑️' }); });
    expect(screen.getAllByTestId('confirm-icon')).toHaveLength(1);
    expect(screen.getByTestId('confirm-icon').querySelector('svg')).not.toBeNull();
    expect(screen.getByRole('alertdialog').textContent).not.toMatch(/🗑|⚠/u);
  });
  it('the default is the warning icon; an empty icon means none', async () => {
    show();
    await act(async () => { void api!.confirm('Sure?'); });
    expect(screen.getByTestId('confirm-icon').querySelector('svg')).not.toBeNull();
    expect(screen.getByRole('alertdialog').textContent).not.toMatch(/⚠/u);
  });
  it('no icon when the caller passes an empty one', async () => {
    show();
    await act(async () => { void api!.confirm('Clear the list?', { icon: '' }); });
    expect(screen.queryByTestId('confirm-icon')).toBeNull();
  });
});
