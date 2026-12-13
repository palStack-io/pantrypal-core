import { CountUp } from '../ui/CountUp';
import { Lift, Pop } from '../../vendor/palstack-motion-kit';
import { Clock, Users, Heart, ShoppingCart } from 'lucide-react';
import { getColors, spacing, borderRadius, getFreshness } from '../../colors';
import { useTheme } from '../../context/ThemeContext';
import RecipeImagePlaceholder from '../RecipeImagePlaceholder';
import type { Recipe } from './types';
import { getIngredientMatches, missingMatches, matchDisplayName, extractIngredientName } from './helpers';

interface RecipeCardProps {
  recipe: Recipe;
  /** First-render rise (useStagger) from the page. */
  style?: React.CSSProperties;
  colors: ReturnType<typeof getColors>;
  onToggleFavorite: (id: string | number, e: React.MouseEvent) => void;
  onClick: () => void;
  onAddMissingToShoppingList: (recipe: Recipe, e: React.MouseEvent) => void;
}

export function RecipeCard({ recipe, colors, onToggleFavorite, onClick, onAddMissingToShoppingList, style }: RecipeCardProps) {
  const { isDark } = useTheme();
  // Was five separate hardcoded palettes on one card (#22c55e/#f59e0b/#ef4444
  // from Tailwind, #16a34a/#dc2626 from another set). One ramp now, shared with
  // the inventory cards and Insights so "expiring" is the same colour everywhere.
  const fresh = getFreshness(isDark);
  const matchPercentage = Math.round(recipe.match_percentage || 0);
  const missingCount = recipe.missing_ingredient_count || 0;
  const expiringCount = recipe.expiring_ingredient_count || 0;
  const getMatchColor = (pct: number) => pct >= 75 ? fresh.fresh.fg : pct >= 50 ? fresh.soon.fg : fresh.urgent.fg;
  const matches = getIngredientMatches(recipe);
  const available = matches.filter(m => m.status === 'available' || m.status === 'substitute');
  const partial = matches.filter(m => m.status === 'partial');
  const missing = missingMatches(recipe);
  const missingCountDisplay = missing.length || missingCount;
  const expiringIngredients = (recipe.expiring_ingredients || []).map(extractIngredientName);
  const chips: { key: string; label: string; title?: string; tone: { bg: string; fg: string } }[] = [];
  const seen = new Set<string>();
  const addChip = (label: string, tone: { bg: string; fg: string }, title?: string) => {
    const k = label.trim().toLowerCase();
    if (!k || seen.has(k) || chips.length >= 5) return;
    seen.add(k); chips.push({ key: `${chips.length}-${k}`, label, title, tone });
  };
  // One tint only (design pass 2026-12-03): four colours with no key read as noise. "Expiring" is the one that asks
  // for action and the line above names it; missing, to-check and have chips are neutral.
  const neutral = { bg: colors.background, fg: colors.textSecondary };
  expiringIngredients.slice(0, 2).forEach((ing) => addChip(ing, fresh.soon));
  missing.slice(0, 2).forEach((m) => addChip(matchDisplayName(m), neutral));
  partial.slice(0, 2).forEach((m) => addChip(matchDisplayName(m), neutral));
  available.slice(0, 2).forEach((m) => addChip(matchDisplayName(m), neutral));

  return (
    // *** STRETCHED LINK, NOT A CLICKABLE DIV. ***
    // This was `<div onClick>`: not reachable by Tab, invisible to a screen
    // reader as a control, no middle-click and no open-in-new-tab -- the same
    // defect the sidebar nav had. Now that a recipe has a URL it can be a real
    // link, but the card also contains buttons (favourite, add-to-list) and a
    // link may not wrap a button. So the <a> covers the card via an absolutely
    // positioned ::after, and the buttons sit above it on z-index.
    // The shared motion kit's Lift (lively, 2026-11-30): tilts toward the pointer, lifts on hover, sinks on press.
    <Lift style={{ position: 'relative', background: colors.card, borderRadius: borderRadius.lg, overflow: 'hidden', transition: 'color 0.2s var(--ease-out), background-color 0.2s var(--ease-out), border-color 0.2s var(--ease-out), box-shadow var(--mk-base) var(--mk-ease), opacity 0.2s var(--ease-out)', border: `1px solid ${colors.border}` , ...style}}>
      {/* No image used to mean no image AREA — the card collapsed straight into
          its title. Every recipe now gets the same 140px band, real photo or not. */}
      {recipe.image_url ? (
        <div style={{ position: 'relative' }}>
          <img src={recipe.image_url} alt="" style={{ width: '100%', height: '140px', objectFit: 'cover', display: 'block' }} />
        </div>
      ) : (
        <RecipeImagePlaceholder name={recipe.name} style={{ height: '140px' }} radius="0" iconSize={44} />
      )}
      <div style={{ padding: spacing.md, borderBottom: `1px solid ${colors.border}` }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: spacing.sm }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flex: 1 }}>
            <a
              href={`/recipes/${recipe.id}`}
              className="stretched-link"
              onClick={(e) => {
                // Let the browser handle modified clicks so open-in-new-tab works.
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                e.preventDefault();
                onClick();
              }}
              style={{ fontSize: '16px', fontWeight: '600', color: colors.textPrimary, textDecoration: 'none' }}
            >
              <span translate="no">{recipe.name}</span>
            </a>
          </div>
          <button onClick={(e) => onToggleFavorite(recipe.id, e)} aria-label={recipe.favorite ? "Remove from favorites" : "Add to favorites"} style={{ position: 'relative', zIndex: 2, background: 'none', border: 'none', cursor: 'pointer', width: '44px', height: '44px', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0, color: recipe.favorite ? fresh.urgent.fg : colors.textSecondary }}><Pop replay={recipe.favorite ? 'on' : 'off'} style={{ display: 'flex' }}><Heart size={18} fill={recipe.favorite ? fresh.urgent.fg : 'none'} /></Pop></button>
        </div>
        <div style={{ display: 'flex', gap: spacing.md, fontSize: '13px', color: colors.textSecondary }}>
          {(recipe.total_time || 0) > 0 && <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}><Clock size={14} aria-hidden="true" /> {((recipe.total_time) === 1 ? `${recipe.total_time} min` : `${recipe.total_time} min`)}</span>}
          {(recipe.servings || 0) > 0 && <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}><Users size={14} aria-hidden="true" /> {recipe.servings}</span>}
        </div>
        {/* Polish 2026-11-30: one line of numbers instead of a three-box stat strip plus a row of badges. */}
        <div style={{ marginTop: spacing.sm, fontSize: '14px', color: colors.textSecondary, fontVariantNumeric: 'tabular-nums', display: 'flex', flexWrap: 'wrap', gap: '4px 10px' }}>
          <span><strong style={{ color: getMatchColor(matchPercentage), fontWeight: 700 }}><CountUp value={matchPercentage} format={(n) => `${Math.round(n)}%`} /></strong> {"Match".toLowerCase()}</span>
          {expiringCount > 0 && <span style={{ color: fresh.soon.fg, fontWeight: 600 }}>{((expiringCount) === 1 ? `${expiringCount} expiring` : `${expiringCount} expiring`)}</span>}
          {missingCountDisplay > 0 && <span>{((missingCountDisplay) === 1 ? `${missingCountDisplay} missing` : `${missingCountDisplay} missing`)}</span>}
        </div>
      </div>
      <div style={{ padding: spacing.md, display: 'flex', flexDirection: 'column', gap: spacing.sm, flex: 1 }}>
        {chips.length > 0 && <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
          {/* Each ingredient once: expiring first and tinted, then missing, to check, have. */}
          {chips.slice(0, 4).map((c) => (
            <span key={c.key} translate="no" style={{ fontSize: '12px', fontWeight: '500', padding: '4px 8px', borderRadius: borderRadius.sm, background: c.tone.bg, color: c.tone.fg, border: c.tone === neutral ? `1px solid ${colors.border}` : '1px solid transparent' }}>{c.label}</span>
          ))}
        </div>}
        {missingCountDisplay > 0 && <button onClick={(e) => onAddMissingToShoppingList(recipe, e)} style={{ position: 'relative', zIndex: 2, alignSelf: 'flex-start', marginTop: 'auto', minHeight: '44px', padding: `0 ${spacing.sm}`, marginLeft: `-${spacing.sm}`, borderRadius: borderRadius.md, background: 'none', border: 0, fontSize: '14px', fontWeight: 600, color: colors.primary, cursor: 'pointer', fontFamily: 'inherit', display: 'inline-flex', alignItems: 'center', gap: '6px' }}><ShoppingCart size={16} aria-hidden="true" />{((missingCountDisplay) === 1 ? `Add ${missingCountDisplay} missing to the list` : `Add ${missingCountDisplay} missing to the list`)}</button>}
      </div>
    </Lift>
  );
}
