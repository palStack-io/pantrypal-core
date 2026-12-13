import { renderHook } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { staggerStyle, STAGGER_CAP, STAGGER_STEP_MS } from './useStagger';

vi.mock('./useReducedMotion', () => ({ useReducedMotion: vi.fn(() => false) }));
import { useReducedMotion } from './useReducedMotion';
import { useStagger } from './useStagger';

describe('stagger', () => {
  beforeEach(() => vi.mocked(useReducedMotion).mockReturnValue(false));

  it('first item rises with no delay', () => {
    expect(staggerStyle(0)).toMatchObject({ animationDelay: '0ms' });
    expect(String(staggerStyle(0).animation)).toContain('mk-rise');
  });

  it('caps the delay at the cap', () => {
    expect(staggerStyle(20).animationDelay).toBe(`${STAGGER_CAP * STAGGER_STEP_MS}ms`);
    expect(staggerStyle(300).animationDelay).toBe(`${STAGGER_CAP * STAGGER_STEP_MS}ms`);
  });

  it('nothing under reduced motion', () => {
    vi.mocked(useReducedMotion).mockReturnValue(true);
    const { result } = renderHook(() => useStagger(true));
    expect(result.current(3)).toEqual({});
  });

  it('plays the first time the list has items (data arrives after the first render), then never again', () => {
    const { result, rerender } = renderHook(({ ready }) => useStagger(ready), { initialProps: { ready: false } });
    expect(result.current(1)).toEqual({});        // still loading: nothing to rise
    rerender({ ready: true });
    expect(result.current(1)).not.toEqual({});    // the list's first showing rises in
    rerender({ ready: true });
    expect(result.current(1)).toEqual({});        // a filter or an edit later does not replay it
  });
});
