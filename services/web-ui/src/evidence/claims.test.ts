import { describe, it, expect } from 'vitest';
import { EVIDENCE_TEXT } from '../components/EvidenceHint';
import { CLAIMS } from './claims';

describe('the evidence file (5a)', () => {
  it('holds only A or B claims, each with its words, its limits and a source link', () => {
    for (const c of Object.values(CLAIMS)) {
      expect(['A', 'B']).toContain(c.grade);
      const words = EVIDENCE_TEXT[c.id];
      expect(words?.text, c.id).toBeTruthy();
      expect(words?.limits, c.id).toBeTruthy();
      expect(c.url).toMatch(/^https:\/\//);
    }
  });
});
