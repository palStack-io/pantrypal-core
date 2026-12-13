import { describe, it, expect } from 'vitest';
import { useState } from 'react';
import { render, screen, fireEvent, act, waitFor } from '@testing-library/react';
import { Modal } from './Modal';
import { ThemeProvider } from '../context/ThemeContext';

function Harness() {
  const [open, setOpen] = useState(false);
  return (
    <ThemeProvider>
      <button onClick={() => setOpen(true)}>Open it</button>
      <Modal isOpen={open} onClose={() => setOpen(false)} title="Dialog"><input aria-label="field" /></Modal>
    </ThemeProvider>
  );
}

describe('Modal focus (WCAG 2.4.3)', () => {
  it('moves focus in on open and returns it to the opener on Escape', async () => {
    render(<Harness />);
    const opener = screen.getByRole('button', { name: 'Open it' });
    opener.focus();
    act(() => { fireEvent.click(opener); });
    expect(screen.getByRole('dialog')).toContainElement(document.activeElement as HTMLElement);
    act(() => { fireEvent.keyDown(document, { key: 'Escape' }); });
    expect(screen.queryByRole('dialog')).toBeNull();
    // Radix returns focus on the next tick.
    await waitFor(() => expect(document.activeElement).toBe(opener));
  });
});

describe('Layered dismissal (2026-11-11)', () => {
  it('Escape on a ChoicePopover answers the prompt only and leaves the dialog under it open', async () => {
    const { default: ChoicePopover } = await import('./ChoicePopover');
    const { getColors } = await import('../colors');
    const dismissed: string[] = [];
    function Stack() {
      const [prompt, setPrompt] = useState(false);
      const [dialog, setDialog] = useState(true);
      return (
        <ThemeProvider>
          <Modal isOpen={dialog} onClose={() => { dismissed.push('dialog'); setDialog(false); }} title="Receipt"><button onClick={() => setPrompt(true)}>Add to pantry</button></Modal>
          {prompt && (
            <ChoicePopover
              colors={getColors(false, false)}
              title="Share this receipt?"
              options={[{ label: 'Not now', onSelect: () => setPrompt(false) }]}
              onDismiss={() => { dismissed.push('prompt'); setPrompt(false); }}
            />
          )}
        </ThemeProvider>
      );
    }
    render(<Stack />);
    act(() => { fireEvent.click(screen.getByRole('button', { name: 'Add to pantry' })); });
    expect(screen.getByRole('alertdialog', { name: 'Share this receipt?' })).toBeTruthy();
    act(() => { fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' }); });
    expect(dismissed).toEqual(['prompt']);
    expect(screen.getByRole('dialog', { name: 'Receipt' })).toBeTruthy();
  });
});
