import { describe, it, expect, vi, afterEach } from 'vitest';
import { crossfade } from './crossfade';

const doc = document as unknown as Record<string, unknown>;
afterEach(() => {
  delete doc.startViewTransition;
  document.documentElement.removeAttribute('data-motion');
});

describe('crossfade (audit X-05)', () => {
  it('runs the update in a view transition when the browser has them', () => {
    const start = vi.fn((cb: () => void) => cb());
    doc.startViewTransition = start;
    const update = vi.fn();
    crossfade(update);
    expect(start).toHaveBeenCalledTimes(1);
    expect(update).toHaveBeenCalledTimes(1);
  });
  it('just updates when motion is reduced', () => {
    const start = vi.fn();
    doc.startViewTransition = start;
    document.documentElement.setAttribute('data-motion', 'reduced');
    const update = vi.fn();
    crossfade(update);
    expect(start).not.toHaveBeenCalled();
    expect(update).toHaveBeenCalledTimes(1);
  });
  it('just updates without view transitions', () => {
    const update = vi.fn();
    crossfade(update);
    expect(update).toHaveBeenCalledTimes(1);
  });
});
