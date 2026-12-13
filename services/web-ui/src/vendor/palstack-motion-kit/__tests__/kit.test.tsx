import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Count, Fill, FillRing, Flip, Lift, MotionKitProvider, Pop, Reveal, Rise, Sheet, setCountInTests, staggerDelay, T, useReducedMotion } from '../index';

const mq = (matches: boolean) => vi.fn().mockImplementation((query: string) => ({
  matches, media: query, onchange: null, addListener: vi.fn(), removeListener: vi.fn(),
  addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: vi.fn(),
}));
let saved: typeof window.matchMedia;
beforeEach(() => { saved = window.matchMedia; });
afterEach(() => { window.matchMedia = saved; document.documentElement.removeAttribute('data-motion'); });

function Probe() { return <span data-testid="probe">{String(useReducedMotion())}</span>; }

describe('reduced motion comes from the app, not the device alone', () => {
  it('app says reduced while the device says full: every move renders its reduced version', () => {
    window.matchMedia = mq(false);
    render(<MotionKitProvider reduced><Probe /><Rise>a</Rise><Sheet>b</Sheet><Pop>c</Pop><Lift>d</Lift></MotionKitProvider>);
    expect(screen.getByTestId('probe').textContent).toBe('true');
    for (const t of ['a', 'b', 'c', 'd']) expect(screen.getByText(t).closest('[data-move]')!.getAttribute('data-reduced')).toBe('true');
    expect(document.documentElement.getAttribute('data-motion')).toBe('reduced');
  });

  it('app says full while the device says reduce: moves run, html says full', () => {
    window.matchMedia = mq(true);
    render(<MotionKitProvider reduced={false}><Probe /><Rise>a</Rise></MotionKitProvider>);
    expect(screen.getByTestId('probe').textContent).toBe('false');
    expect(screen.getByText('a').getAttribute('data-reduced')).toBe('false');
    expect(document.documentElement.getAttribute('data-motion')).toBe('full');
  });

  it('outside a provider the device setting decides', () => {
    window.matchMedia = mq(true);
    render(<Probe />);
    expect(screen.getByTestId('probe').textContent).toBe('true');
  });

  it('the provider writes the tokens as CSS variables', () => {
    render(<MotionKitProvider reduced={false}><span /></MotionKitProvider>);
    expect(document.documentElement.style.getPropertyValue('--mk-stagger')).toBe(`${T.stagger.step}ms`);
  });
});

describe('moves', () => {
  it('stagger: items past the cap share the last delay', () => {
    expect(staggerDelay(0)).toBe(0);
    expect(staggerDelay(300)).toBe(((T.stagger.max - 1) * T.stagger.step) / 1000);
    expect(staggerDelay(300, 30, 8)).toBe(0.21);
  });

  it('Flip reduced renders only the face showing', () => {
    render(<MotionKitProvider reduced><Flip flipped front={<b>front</b>} back={<b>back</b>} /></MotionKitProvider>);
    expect(screen.queryByText('front')).toBeNull();
    expect(screen.getByText('back')).toBeTruthy();
  });

  it('Fill reports its value and clamps it', () => {
    render(<MotionKitProvider reduced><Fill value={1.7} label="Used" /><FillRing value={0.5} label="Half" /></MotionKitProvider>);
    expect(screen.getByRole('progressbar', { name: 'Used' }).getAttribute('aria-valuenow')).toBe('100');
    expect(screen.getByRole('img', { name: 'Half' })).toBeTruthy();
  });

  it('Pop with replay: still on first show, pops again when replay changes', () => {
    const { rerender } = render(<MotionKitProvider reduced={false}><Pop replay="off">h</Pop></MotionKitProvider>);
    const first = screen.getByText('h');
    expect(first.style.opacity === '' || first.style.opacity === '1').toBe(true);
    rerender(<MotionKitProvider reduced={false}><Pop replay="on">h</Pop></MotionKitProvider>);
    expect(screen.getByText('h')).not.toBe(first);
  });

  it('Reveal shows at once when reduced', () => {
    render(<MotionKitProvider reduced><Reveal><i>inside</i></Reveal></MotionKitProvider>);
    expect(screen.getByText('inside')).toBeTruthy();
  });
});

describe('Count (house count-up)', () => {
  afterEach(() => setCountInTests(false));
  it('is final at once in tests and under reduced motion, label is the final value', () => {
    render(<MotionKitProvider reduced={false}><Count value={42} /></MotionKitProvider>);
    expect(screen.getByLabelText('42')).toBeTruthy();
  });
  it('counts from 0 to the value when allowed to animate', async () => {
    setCountInTests(true);
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'performance'] });
    render(<MotionKitProvider reduced={false}><Count value={100} /></MotionKitProvider>);
    const visible = () => screen.getByLabelText('100').children[1].textContent;
    expect(visible()).toBe('0');
    await act(async () => { vi.advanceTimersByTime(2000); });
    expect(visible()).toBe('100');
    vi.useRealTimers();
  });
});
