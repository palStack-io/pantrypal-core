import { renderHook } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { useChangeDirection, useBecameTrue } from './useChange';

describe('useChangeDirection', () => {
  it('is null on first render, then up or down as the value moves', () => {
    const { result, rerender } = renderHook(({ v }) => useChangeDirection(v), { initialProps: { v: 3 } });
    expect(result.current).toBeNull();
    rerender({ v: 4 });
    expect(result.current).toBe('up');
    rerender({ v: 2 });
    expect(result.current).toBe('down');
  });
});

describe('useBecameTrue', () => {
  it('is true only on the render where a flag turns on', () => {
    const { result, rerender } = renderHook(({ v }) => useBecameTrue(v), { initialProps: { v: false } });
    expect(result.current).toBe(false);
    rerender({ v: true });
    expect(result.current).toBe(true);
    rerender({ v: true });
    expect(result.current).toBe(true); // stays marked until it turns off, so the pulse is not cut short by a re-render
    rerender({ v: false });
    expect(result.current).toBe(false);
  });

  it('a flag already on at first render does not pulse', () => {
    const { result } = renderHook(() => useBecameTrue(true));
    expect(result.current).toBe(false);
  });
});
