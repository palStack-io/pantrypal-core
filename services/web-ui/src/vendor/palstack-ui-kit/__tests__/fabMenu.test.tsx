import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { FabMenu } from '../FabMenu';

const make = () => {
  const add = vi.fn(); const list = vi.fn(); const scan = vi.fn();
  render(
    <FabMenu
      primary={{ id: 'add', label: 'Add item', onSelect: add }}
      actions={[{ id: 'list', label: 'Type a list', onSelect: list }, { id: 'scan', label: 'Scan receipt', onSelect: scan }]}
      moreLabel="More ways to add"
      primaryId="tour-add"
    />,
  );
  return { add, list, scan };
};

describe('FabMenu', () => {
  it('runs the main action at once, with no menu open', () => {
    const { add } = make();
    fireEvent.click(screen.getByRole('button', { name: 'Add item' }));
    expect(add).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.getElementById('tour-add')).not.toBeNull();
  });

  it('opens the other ways from the toggle, focuses the first, and runs the one picked', () => {
    const { list, scan } = make();
    const more = screen.getByRole('button', { name: 'More ways to add' });
    expect(more.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(more);
    expect(more.getAttribute('aria-expanded')).toBe('true');
    const items = screen.getAllByRole('menuitem');
    expect(items.map((i) => i.textContent)).toEqual(['Type a list', 'Scan receipt']);
    expect(document.activeElement).toBe(items[0]);
    fireEvent.click(items[1]);
    expect(scan).toHaveBeenCalledTimes(1);
    expect(list).not.toHaveBeenCalled();
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('moves with the arrow keys, and Escape closes and gives focus back to the toggle', () => {
    make();
    const more = screen.getByRole('button', { name: 'More ways to add' });
    fireEvent.keyDown(more, { key: 'ArrowUp' });
    const menu = screen.getByRole('menu');
    const items = screen.getAllByRole('menuitem');
    fireEvent.keyDown(menu, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(items[1]);
    fireEvent.keyDown(menu, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(items[0]);
    fireEvent.keyDown(menu, { key: 'End' });
    expect(document.activeElement).toBe(items[1]);
    fireEvent.keyDown(menu, { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(more);
  });

  it('closes on a press outside', () => {
    make();
    fireEvent.click(screen.getByRole('button', { name: 'More ways to add' }));
    expect(screen.getByRole('menu')).toBeTruthy();
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('is a plain floating button with no toggle when there is nothing else', () => {
    const add = vi.fn();
    render(<FabMenu primary={{ id: 'add', label: 'Add item', onSelect: add }} moreLabel="More" />);
    expect(screen.queryByRole('button', { name: 'More' })).toBeNull();
    expect(screen.getAllByRole('button')).toHaveLength(1);
  });

  it('compact: icon only, the label stays the accessible name', () => {
    render(<FabMenu primary={{ id: 'add', label: 'Add item', icon: <svg />, onSelect: () => {} }} moreLabel="More" compact />);
    const b = screen.getByRole('button', { name: 'Add item' });
    expect(b.textContent).toBe('');
    expect(b.closest('[data-piece="fab-menu"]')?.getAttribute('data-compact')).toBe('true');
  });
});
