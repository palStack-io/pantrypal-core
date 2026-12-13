import { getColors, borderRadius as radii } from '../colors';
import { useTheme } from '../context/ThemeContext';

/**
 * Warm amber tile with a centred utensil glyph — shown wherever a recipe has no
 * image of its own.
 *
 * Port of `mobile/src/components/RecipeImagePlaceholder.tsx`, which solved this
 * on the phone months before web did. Web had two different wrong answers:
 * `CommunityRecipesPage` rendered a 56px grey 🍽️ on the page background, and
 * `RecipeCard` had no fallback element at all, so an imageless recipe simply
 * had no image area and the card collapsed.
 *
 * Note this also replaces the seeded 640x480 "recipe photos", which were
 * generated tiles with the recipe title burned into the pixels — drawn into a
 * 140px-tall box with `objectFit: cover`, so the baked-in title was sliced
 * mid-word and duplicated the card's own heading.
 */
/**
 * N-07 (2026-11-19): every recipe without a photo looked the same. Given the recipe's `name`, the tile takes one of
 * six muted hues (the same name always gets the same one) and shows the name's first letter instead of the
 * utensil, so a grid of imageless recipes can be told apart at a glance. No name: the amber utensil tile as before.
 */
const HUES = [24, 8, 145, 200, 265, 45] as const;

export function placeholderLook(name: string | null | undefined): { hue: number; initial: string } | null {
  const text = (name ?? '').trim();
  const match = text.match(/\p{L}|\p{N}/u);
  if (!match) return null;
  let hash = 0;
  for (const ch of text.toLowerCase()) hash = (hash * 31 + ch.codePointAt(0)!) >>> 0;
  return { hue: HUES[hash % HUES.length], initial: match[0].toLocaleUpperCase() };
}

interface RecipeImagePlaceholderProps {
  /** The recipe's name: picks the tint and the letter shown (N-07). */
  name?: string | null;
  /** Fixed square. Omit to fill the parent. */
  size?: number;
  /** Glyph size; defaults to half of `size`, or 48 when unsized. */
  iconSize?: number;
  radius?: string;
  style?: React.CSSProperties;
}

export function RecipeImagePlaceholder({ name, size, iconSize, radius, style }: RecipeImagePlaceholderProps) {
  const { isDark, highContrast } = useTheme();
  const colors = getColors(isDark, highContrast);
  const glyph = iconSize ?? (size != null ? Math.round(size * 0.5) : 48);

  // Brighter amber on dark grounds, warmer orange on light ones, so the tile
  // keeps the same weight in both themes rather than glaring in one.
  // Flat tints (design pass 2026-12-03): the standard has no decorative gradients.
  const wash = hexA(colors.primary, isDark ? 0.24 : 0.18);
  const glyphColor = hexA(isDark ? colors.primary : colors.primaryDark, isDark ? 0.65 : 0.5);
  const look = placeholderLook(name);
  if (look) {
    const { hue, initial } = look;
    const tint = isDark ? `hsla(${hue}, 50%, 48%, 0.28)` : `hsla(${hue}, 65%, 55%, 0.22)`;
    const ink = isDark ? `hsl(${hue}, 60%, 78%)` : `hsl(${hue}, 55%, 30%)`;
    const letter = Math.round(iconSize != null ? iconSize * 1.3 : (size ?? 96) * 0.5);
    return (
      <div
        aria-hidden="true"
        data-testid="recipe-placeholder-initial"
        style={{
          width: size ?? '100%',
          height: size ?? '100%',
          background: tint,
          borderRadius: radius ?? radii.sm,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          overflow: 'hidden',
          ...style,
        }}
      >
        <span style={{ fontSize: letter, fontWeight: 700, lineHeight: 1, color: ink }}>{initial}</span>
      </div>
    );
  }

  return (
    <div
      aria-hidden="true"
      style={{
        width: size ?? '100%',
        height: size ?? '100%',
        background: wash,
        borderRadius: radius ?? radii.sm,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
        ...style,
      }}
    >
      {/* Fork and spoon. Matches the Ionicons "restaurant" glyph mobile uses. */}
      <svg width={glyph} height={glyph} viewBox="0 0 24 24" fill="none" stroke={glyphColor} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
        <path d="M7 2v9a3 3 0 0 0 6 0V2" />
        <path d="M10 2v20" />
        <path d="M17 2c-1.5 2-2 4-2 7s.5 4 2 4v9" />
      </svg>
    </div>
  );
}

/** `#rrggbb` + alpha -> `rgba(...)`. Kept local; the app has no colour util. */
function hexA(hex: string, alpha: number): string {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const n = parseInt(full, 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

export default RecipeImagePlaceholder;
