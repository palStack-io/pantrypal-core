// The vendored copy is never edited by hand: change tools/palstack-motion-kit and run scripts/vendor.sh again.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const sums = join(root, 'SHA256SUMS');

describe('palstack-motion-kit (vendored copy)', () => {
  it.runIf(existsSync(sums))('matches SHA256SUMS: edit the kit in the monorepo, then vendor again', () => {
    const edited = readFileSync(sums, 'utf8').trim().split('\n').map((line) => {
      const [hash, file] = line.split(/\s+\.?\//);
      const now = createHash('sha256').update(readFileSync(join(root, file))).digest('hex');
      return now === hash.trim() ? null : file;
    }).filter(Boolean);
    expect(edited).toEqual([]);
  });
});
