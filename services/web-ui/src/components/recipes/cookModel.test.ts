import { describe, it, expect } from 'vitest';
import { findTimes, stepUses, readyAt, clock, stepText, timerLabel, UNTIMED_STEP_SECONDS } from './cookModel';

describe('findTimes', () => {
  it('turns "about 4 minutes" into a 4 minute timer, keeping the words', () => {
    const s = 'Sear the chicken until golden, about 4 minutes, then remove.';
    const [t] = findTimes(s);
    expect(t.seconds).toBe(240);
    expect(t.text).toBe('about 4 minutes');
    expect(s.slice(t.start, t.end)).toBe('about 4 minutes');
  });

  it('finds every time in a step', () => {
    const times = findTimes('Stir-fry 3 minutes, then garlic and ginger for 30 seconds.');
    expect(times.map(t => t.seconds)).toEqual([180, 30]);
    expect(times[1].text).toBe('30 seconds');
  });

  it('uses the low end of a range', () => {
    expect(findTimes('Bake 25-30 min.')[0].seconds).toBe(1500);
    expect(findTimes('Simmer 4 to 5 minutes')[0].seconds).toBe(240);
  });

  it('reads hours, fractions and decimals', () => {
    expect(findTimes('Roast 1 1/2 hours')[0].seconds).toBe(5400);
    expect(findTimes('Rest 1.5 hrs')[0].seconds).toBe(5400);
    expect(findTimes('Chill 1 hour')[0].seconds).toBe(3600);
  });

  it('reads Spanish steps', () => {
    expect(findTimes('Cocina unos 10 minutos')[0].seconds).toBe(600);
  });

  it('finds nothing in a step with no time', () => {
    expect(findTimes('Heat oil in a wok over high heat.')).toEqual([]);
    expect(findTimes('Cut into 2 cm pieces')).toEqual([]);
    expect(findTimes('')).toEqual([]);
  });
});

describe('stepUses', () => {
  const rows = [{ name: 'chicken breast' }, { name: 'vegetable oil' }, { name: 'carrots' }, { name: 'soy sauce' }, { name: 'fresh ginger' }];

  it('finds the ingredients a step names, by a word of the name', () => {
    expect(stepUses('Sear the chicken in the oil', rows)).toEqual([0, 1]);
  });

  it('matches singular and plural', () => {
    expect(stepUses('Add the carrot', rows)).toEqual([2]);
  });

  it('ignores describing words like "fresh"', () => {
    expect(stepUses('Serve fresh', rows)).toEqual([]);
    expect(stepUses('Add ginger', rows)).toEqual([4]);
  });
});

describe('readyAt', () => {
  const now = new Date('2026-12-08T18:40:00');

  it('adds the times ahead and a minute for each untimed step', () => {
    // From step 2 (index 2): 240 + 180 + one untimed step
    const at = readyAt(now, 2, [0, 0, 240, 180, 0]);
    expect(at!.getTime() - now.getTime()).toBe((240 + 180 + UNTIMED_STEP_SECONDS) * 1000);
  });

  it('counts a running timer by what is left on it', () => {
    const at = readyAt(now, 2, [0, 0, 240, 180, 0], { 2: 100 });
    expect(at!.getTime() - now.getTime()).toBe((100 + 180 + UNTIMED_STEP_SECONDS) * 1000);
  });

  it('is null when no step ahead has a time', () => {
    expect(readyAt(now, 0, [0, 0, 0])).toBeNull();
    expect(readyAt(now, 2, [300, 0, 0])).toBeNull();
  });

  it('keeps a timer left running on an earlier step', () => {
    const at = readyAt(now, 2, [600, 0, 0], { 0: 500 });
    expect(at!.getTime() - now.getTime()).toBe(500 * 1000);
  });
});

describe('helpers', () => {
  it('clock', () => {
    expect(clock(192)).toBe('3:12');
    expect(clock(5)).toBe('0:05');
    expect(clock(3870)).toBe('1:04:30');
    expect(clock(-3)).toBe('0:00');
  });
  it('stepText reads strings and objects', () => {
    expect(stepText('a')).toBe('a');
    expect(stepText({ text: 'b' })).toBe('b');
    expect(stepText({ instruction: 'c' })).toBe('c');
    expect(stepText(undefined)).toBe('');
  });
  it('timerLabel takes the first word', () => {
    expect(timerLabel('Sear the chicken')).toBe('Sear');
    expect(timerLabel('1. stir')).toBeNull();
  });
});
