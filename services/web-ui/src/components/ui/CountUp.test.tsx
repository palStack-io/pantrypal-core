import { render, screen, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { CountUp } from './CountUp';
import { setCountUpInTests } from '../../motion/countUp';
import { MotionKitProvider } from '../../vendor/palstack-motion-kit';

vi.mock('../../motion/useReducedMotion', () => ({ useReducedMotion: vi.fn(() => false) }));
import { useReducedMotion } from '../../motion/useReducedMotion';

// A controllable clock for requestAnimationFrame.
let now = 0;
let queue: FrameRequestCallback[] = [];
const advance = (ms: number) => act(() => {
  const end = now + ms;
  while (now < end) {
    now += 16;
    const run = queue; queue = [];
    run.forEach(cb => cb(now));
  }
});

beforeEach(() => {
  now = 0; queue = [];
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => { queue.push(cb); return queue.length; });
  vi.stubGlobal('cancelAnimationFrame', () => {});
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  setCountUpInTests(true);
  vi.mocked(useReducedMotion).mockReturnValue(false);
});
afterEach(() => { setCountUpInTests(false); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const shown = () => screen.getByTestId('count').querySelectorAll('[aria-hidden="true"]')[1].textContent; // the visible layer

describe('CountUp', () => {
  it('counts from 0 to the value on arrival', () => {
    render(<span data-testid="count"><CountUp value={96} /></span>);
    expect(shown()).toBe('0');
    advance(350);
    const mid = Number(shown());
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThan(96);
    advance(500);
    expect(shown()).toBe('96');
  });

  it('starts from the old value when the value changes', () => {
    const { rerender } = render(<span data-testid="count"><CountUp value={10} /></span>);
    advance(800);
    rerender(<span data-testid="count"><CountUp value={20} /></span>);
    expect(shown()).toBe('10');
    advance(800);
    expect(shown()).toBe('20');
  });

  it('is final at once under reduced motion', () => {
    // The count reads the shared motion kit's provider, which the app feeds its own Reduce motion answer.
    render(<MotionKitProvider reduced><span data-testid="count"><CountUp value={96} /></span></MotionKitProvider>);
    expect(shown()).toBe('96');
  });

  it('is final at once in other tests (no opt-in)', () => {
    setCountUpInTests(false);
    render(<span data-testid="count"><CountUp value={42} /></span>);
    expect(shown()).toBe('42');
  });

  it('reserves the final width and labels the final value', () => {
    render(<span data-testid="count"><CountUp value={1234} format={(n) => Math.round(n).toLocaleString('en-US')} /></span>);
    const slot = screen.getByLabelText('1,234');
    expect(slot).toBeInTheDocument();
    expect(slot.querySelector('[aria-hidden="true"]')).not.toBeNull();
    expect(slot.textContent).toContain('1,234'); // the invisible final text holds the width
  });
});
