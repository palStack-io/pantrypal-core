import { describe, it, expect } from 'vitest';
import { importOutcome, providerLabel } from './importOutcome';

describe('importOutcome', () => {
  it('is a success when nothing failed', () => {
    expect(importOutcome({ imported: 13, updated: 0, failed: 0 })).toEqual({ ok: true, count: 13 });
  });

  it('counts re-synced recipes as well as new ones', () => {
    expect(importOutcome({ imported: 2, updated: 11, failed: 0 })).toEqual({ ok: true, count: 13 });
  });

  // The demo toasted "Imported 0 recipes successfully!" when all 13 had failed.
  it('is NOT a success when any recipe failed, and says how many', () => {
    expect(importOutcome({ imported: 0, updated: 0, failed: 13 })).toEqual({ ok: false, count: 0, failed: 13 });
  });
});

describe('providerLabel', () => {
  it('names the connected service', () => {
    expect(providerLabel(['mealie'])).toBe('Mealie');
    expect(providerLabel(['tandoor'])).toBe('Tandoor');
  });

  it('falls back to a generic label when several or none are connected', () => {
    expect(providerLabel(['mealie', 'tandoor'])).toBeNull();
    expect(providerLabel([])).toBeNull();
  });
});
