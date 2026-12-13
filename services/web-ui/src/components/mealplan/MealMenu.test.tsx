import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ThemeProvider } from '../../context/ThemeContext';
import { MealMenu } from './MealMenu';

function setup() {
  const onA = vi.fn();
  const onB = vi.fn();
  const onC = vi.fn();
  render(
    <ThemeProvider>
      <button type="button">outside</button>
      <MealMenu label="More actions for Chili" items={[
        { key: 'a', label: 'Move to…', ariaLabel: 'Move Chili', onSelect: onA },
        { key: 'b', label: 'Reminder', ariaLabel: 'Remind Chili', onSelect: onB },
        { key: 'c', label: 'Remove', ariaLabel: 'Remove Chili', onSelect: onC },
      ]} />
    </ThemeProvider>,
  );
  return { onA, onB, onC, trigger: screen.getByRole('button', { name: 'More actions for Chili' }) };
}

describe('MealMenu', () => {
  it('opens on click and lists items by their accessible names', () => {
    const { trigger } = setup();
    expect(screen.queryByRole('menu')).toBeNull();
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(trigger);
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getAllByRole('menuitem').map((i) => i.getAttribute('aria-label'))).toEqual(['Move Chili', 'Remind Chili', 'Remove Chili']);
  });

  it('focuses the first item on open', () => {
    const { trigger } = setup();
    fireEvent.click(trigger);
    expect(document.activeElement).toBe(screen.getByRole('menuitem', { name: 'Move Chili' }));
  });

  it('Escape closes and returns focus to the trigger', () => {
    const { trigger } = setup();
    fireEvent.click(trigger);
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it('arrow keys move between items and wrap; Home and End jump', () => {
    const { trigger } = setup();
    fireEvent.click(trigger);
    const menu = screen.getByRole('menu');
    const items = screen.getAllByRole('menuitem');
    fireEvent.keyDown(menu, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(items[1]);
    fireEvent.keyDown(menu, { key: 'ArrowDown' });
    fireEvent.keyDown(menu, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(items[0]);
    fireEvent.keyDown(menu, { key: 'ArrowUp' });
    expect(document.activeElement).toBe(items[2]);
    fireEvent.keyDown(menu, { key: 'Home' });
    expect(document.activeElement).toBe(items[0]);
    fireEvent.keyDown(menu, { key: 'End' });
    expect(document.activeElement).toBe(items[2]);
  });

  it('selecting an item calls onSelect once and closes', () => {
    const { trigger, onB } = setup();
    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole('menuitem', { name: 'Remind Chili' }));
    expect(onB).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('a click outside closes it', () => {
    const { trigger } = setup();
    fireEvent.click(trigger);
    fireEvent.mouseDown(screen.getByRole('button', { name: 'outside' }));
    expect(screen.queryByRole('menu')).toBeNull();
  });
});
