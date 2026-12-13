/**
 * "Priya Patel" -> "PP"; "Jordan Lee · Personal" -> "JL"; "demo3" -> "DE".
 *
 * Shared so the login persona picker and the profile page draw the same avatar
 * for the same person — they were drawing different things, and the profile
 * page (the one screen whose job is your identity) had no avatar at all.
 */
export function initialsOf(name: string): string {
  const base = (name || '').split('·')[0].trim();
  if (!base) return '?';
  const words = base.split(/\s+/).filter(Boolean);
  if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
  return base.slice(0, 2).toUpperCase();
}

export default initialsOf;
