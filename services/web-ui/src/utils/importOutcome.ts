/** What a Mealie/Tandoor import did, reduced to what the Recipes page tells the user. */
export type ImportOutcome = { ok: true; count: number } | { ok: false; count: number; failed: number };

export const importOutcome = (stats: { imported: number; updated: number; failed: number }): ImportOutcome => {
  const count = (stats.imported || 0) + (stats.updated || 0);
  return stats.failed > 0 ? { ok: false, count, failed: stats.failed } : { ok: true, count };
};

const PROVIDER_NAMES: Record<string, string> = { mealie: 'Mealie', tandoor: 'Tandoor' };

/** Brand name for the sync button when exactly one service is connected; null means "use the generic label". */
export const providerLabel = (providers: string[]): string | null =>
  providers.length === 1 ? PROVIDER_NAMES[providers[0]] ?? null : null;
