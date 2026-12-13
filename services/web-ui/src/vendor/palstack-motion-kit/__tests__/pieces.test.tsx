// Pieces added in 0.2.0 (from finPal's kit, 2026-12-11): FillBar, StepIn, Swap, Glide, Shuffle and the quiet entrance.
import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FillBar, Glide, ListItem, ListPresence, MotionKitProvider, QuietEntrance, Rise, Shuffle, StepIn, Swap, useFirstVisitThisSession } from '../index';

const move = (el: Element | null) => el!.closest('[data-move]')!;
afterEach(() => { sessionStorage.clear(); vi.useRealTimers(); });

describe('FillBar', () => {
  it('reduced: drawn at its value, clamped to 0..1', () => {
    const { container } = render(<MotionKitProvider reduced><FillBar value={1.4} /><FillBar value={Number.NaN} /></MotionKitProvider>);
    const bars = container.querySelectorAll('[data-move="fill"]');
    expect(bars[0].getAttribute('data-reduced')).toBe('true');
    expect((bars[0] as HTMLElement).style.width).toBe('100%');
    expect((bars[1] as HTMLElement).style.width).toBe('0%');
  });
  it('full: grows from the left', () => {
    const { container } = render(<MotionKitProvider reduced={false}><FillBar value={0.5} /></MotionKitProvider>);
    const bar = container.querySelector('[data-move="fill"]') as HTMLElement;
    expect(bar.getAttribute('data-reduced')).toBe('false');
    expect(bar.style.width).toBe('50%');
    expect(bar.style.transformOrigin).toBe('left');
  });
});

describe('StepIn, Swap, Glide', () => {
  it('mark which version rendered', () => {
    for (const reduced of [true, false]) {
      const { unmount } = render(<MotionKitProvider reduced={reduced}>
        <StepIn>step</StepIn><Swap>swap</Swap><Glide to={40}>glide</Glide>
      </MotionKitProvider>);
      expect(move(screen.getByText('step')).getAttribute('data-move')).toBe('step');
      expect(move(screen.getByText('swap')).getAttribute('data-move')).toBe('swap');
      expect(move(screen.getByText('glide')).getAttribute('data-move')).toBe('glide');
      for (const t of ['step', 'swap', 'glide']) expect(move(screen.getByText(t)).getAttribute('data-reduced')).toBe(String(reduced));
      unmount();
    }
  });
});

describe('Shuffle', () => {
  const cards = [<b key="a">A</b>, <b key="b">B</b>, <b key="c">C</b>];
  it('reduced: shows only the winner and finishes at once', () => {
    vi.useFakeTimers();
    const done = vi.fn();
    render(<MotionKitProvider reduced><Shuffle cards={cards} winner={1} onDone={done} /></MotionKitProvider>);
    expect(screen.queryByText('A')).toBeNull();
    expect(screen.getByText('B')).toBeTruthy();
    vi.advanceTimersByTime(0);
    expect(done).toHaveBeenCalledTimes(1);
  });
  it('full: every card is drawn, the winner on top, and a winner past the end is the last card', () => {
    const { container } = render(<MotionKitProvider reduced={false}><Shuffle cards={cards} winner={9} /></MotionKitProvider>);
    expect(container.querySelector('[data-move="shuffle"]')!.getAttribute('data-winner')).toBe('2');
    for (const t of ['A', 'B', 'C']) expect(screen.getByText(t)).toBeTruthy();
  });
});

describe('quiet entrance', () => {
  it('Rise and ListItem take the fade under QuietEntrance, while staying marked as full motion', () => {
    render(<MotionKitProvider reduced={false}><QuietEntrance.Provider value>
      <Rise>rise</Rise><ListPresence><ListItem key="x">row</ListItem></ListPresence>
    </QuietEntrance.Provider></MotionKitProvider>);
    // data-reduced reports the person's setting; the quiet fade is a choice of the screen, not of the person.
    expect(move(screen.getByText('rise')).getAttribute('data-reduced')).toBe('false');
    expect(move(screen.getByText('row')).getAttribute('data-reduced')).toBe('false');
  });
  it('useFirstVisitThisSession is true once per key per session', () => {
    function Probe({ k }: { k: string }) { return <span>{String(useFirstVisitThisSession(k))}</span>; }
    const first = render(<Probe k="home" />);
    expect(first.container.textContent).toBe('true');
    first.unmount();
    expect(render(<Probe k="home" />).container.textContent).toBe('false');
    expect(render(<Probe k="other" />).container.textContent).toBe('true');
  });
});
