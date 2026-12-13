/**
 * The machine-readable evidence file (PANTRYPAL_ROADMAP 5a, research wave 3). One entry per claim the app may show in a
 * "Why this works" card. Only claims graded A or B in the monorepo's `pantrypal/docs/evidence/food-waste-evidence.md` belong here, in the words
 * approved there (the catalog key holds the wording, so it can be translated); `limits` says what the source cannot show.
 * A claim with any other grade must not be added: `claims.test.ts` fails on it.
 */
export type Grade = 'A' | 'B';

export interface EvidenceClaim {
  id: string;
  grade: Grade;
  /** Catalog keys under `inventory:evidence.<id>`: `text`, `cite`, `limits`. */
  source: string;
  url: string;
  checked: string;
  /** Row in docs/evidence/food-waste-evidence.md. */
  row: number;
}

export const CLAIMS: Record<string, EvidenceClaim> = {
  tracking: {
    id: 'tracking',
    grade: 'A',
    source: 'Svartebekk and others (2025), Cleaner Food Systems 2:100008', // i18n-ignore: a citation stays as published
    url: 'https://doi.org/10.1016/j.clfs.2025.100008',
    checked: '2026-10',
    row: 1,
  },
};
