import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { TabRow, tabPanelProps } from '../TabRow';

const TABS = [{ id: 'profile', label: 'Profile' }, { id: 'security', label: 'Security' }, { id: 'about', label: 'About' }];

function Host({ spy = vi.fn(), start = 'profile' }: { spy?: (id: string) => void; start?: string }) {
  const [v, setV] = useState(start);
  return (
    <>
      <TabRow tabs={TABS} value={v} onChange={(id) => { spy(id); setV(id); }} label="Sections" idPrefix="s" />
      <div {...tabPanelProps(v, 's')}>panel {v}</div>
    </>
  );
}

describe('TabRow', () => {
  it('is a labelled tablist with one tab in the Tab order, wired to its panel', () => {
    render(<Host />);
    expect(screen.getByRole('tablist', { name: 'Sections' })).toBeTruthy();
    const tabs = screen.getAllByRole('tab');
    expect(tabs.map((t) => t.getAttribute('tabindex'))).toEqual(['0', '-1', '-1']);
    expect(tabs[0].getAttribute('aria-selected')).toBe('true');
    const panel = screen.getByRole('tabpanel');
    expect(panel.getAttribute('aria-labelledby')).toBe(tabs[0].id);
    expect(tabs[0].getAttribute('aria-controls')).toBe(panel.id);
  });

  it('chooses on click', () => {
    const spy = vi.fn();
    render(<Host spy={spy} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Security' }));
    expect(spy).toHaveBeenCalledWith('security');
    expect(screen.getByRole('tabpanel').textContent).toBe('panel security');
  });

  it('arrows, Home and End move, choose and focus; arrows wrap', () => {
    render(<Host />);
    const list = screen.getByRole('tablist');
    fireEvent.keyDown(list, { key: 'ArrowLeft' });
    expect(document.activeElement?.textContent).toBe('About');
    fireEvent.keyDown(list, { key: 'ArrowRight' });
    expect(document.activeElement?.textContent).toBe('Profile');
    fireEvent.keyDown(list, { key: 'End' });
    expect(screen.getByRole('tab', { name: 'About' }).getAttribute('aria-selected')).toBe('true');
    fireEvent.keyDown(list, { key: 'Home' });
    expect(screen.getByRole('tabpanel').textContent).toBe('panel profile');
  });

  it('marks the root for the fade only when the row overflows', () => {
    const { container } = render(<Host />);
    const root = container.querySelector('[data-piece="tab-row"]')!;
    // jsdom has no layout: nothing overflows, so no fade.
    expect(root.hasAttribute('data-fade-end')).toBe(false);
    expect(root.hasAttribute('data-fade-start')).toBe(false);
  });
});
