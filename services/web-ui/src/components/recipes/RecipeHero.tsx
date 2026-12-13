import { ArrowLeft, Heart, Minus, Plus, ChefHat } from 'lucide-react';
import { FillRing, Count, Pop } from '../../vendor/palstack-motion-kit';
import { getColors } from '../../colors';
import { isSafeExternalUrl } from '../../utils/validators';
import { providerLabel } from '../../utils/importOutcome';
import * as format from '../../utils/format';
import type { Recipe } from './types';

interface Counts { have: number; check: number; buy: number }

interface RecipeHeroProps {
  recipe: Recipe;
  colors: ReturnType<typeof getColors>;
  isDark: boolean;
  ready: number | null;
  counts: Counts;
  favorite: boolean;
  servings: number;
  scaled: boolean;
  savingScale: boolean;
  onBack: () => void;
  onToggleFavorite: (e: React.MouseEvent) => void;
  onServings: (n: number) => void;
  onSaveScaled: () => void;
  onStartCooking: () => void;
}

/** The heart: outline round button, filled when the recipe is a favourite. */
export function FavoriteButton({ favorite, colors, onToggle }: { favorite: boolean; colors: ReturnType<typeof getColors>; onToggle: (e: React.MouseEvent) => void }) {
  return (
    <button type="button" onClick={onToggle} aria-pressed={favorite} aria-label={favorite ? "Remove from favorites" : "Add to favorites"}
      style={{ width: 48, height: 48, flexShrink: 0, borderRadius: '50%', border: `1px solid ${colors.borderDark}`, background: 'transparent', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', color: favorite ? colors.danger : colors.textSecondary }}>
      <Pop replay={favorite}><Heart size={20} fill={favorite ? 'currentColor' : 'none'} aria-hidden="true" /></Pop>
    </button>
  );
}

/** "family-favorite" -> "Family favorite". Tags are the recipe's data, shown as written apart from the joiners. */
const tagLabel = (tag: string) => {
  const s = tag.replace(/[-_]+/g, ' ').trim();
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : '';
};

/**
 * The top of the recipe page (2026-12-08, the pick B / B2; spec docs/superpowers/specs/2026-12-08-recipe-header-design.md).
 * An open page, no card: on a wide screen the words sit on the left and the recipe's picture on the right, its left edge
 * fading into the page; on a phone the picture runs edge to edge above the words and fades down into the page. The fades
 * are masks on the image, so they meet whatever the page ground is (light or dark). No picture: the words alone.
 */
export function RecipeHero(p: RecipeHeroProps) {
  const { recipe, colors, isDark } = p;
  const chip = isDark ? 'rgba(12, 10, 9, 0.72)' : 'rgba(255, 255, 255, 0.86)';
  const hasPic = !!recipe.image_url;
  const eyebrow = [recipe.cuisine, ...(recipe.tags || []).map(tagLabel)].filter(Boolean).join(' · ');

  const source = recipe.author || recipe.site_name ? (
    <>
      {recipe.author ? <>{"By"} <span translate="no">{recipe.author}</span></> : "Recipe"}
      {recipe.site_name && ` ${"via"} `}
      {recipe.site_name && (isSafeExternalUrl(recipe.external_url)
        ? <a href={recipe.external_url!} target="_blank" rel="noopener noreferrer" translate="no" style={{ color: colors.primary }}>{recipe.site_name}</a>
        : <span translate="no">{recipe.site_name}</span>)}
    </>
  ) : providerLabel([recipe.external_provider || ''])
    ? <>{"From"} <span translate="no">{providerLabel([recipe.external_provider || ''])}</span></>
    : recipe.source === 'url_import' && recipe.external_url
      ? <>{"From a link"}</>
      : recipe.source === 'manual' ? "Your recipe" : "From your recipe collection";

  const times = recipe.times_cooked || 0;
  const facts: { label: string; value: string }[] = [];
  if ((recipe.prep_time || 0) > 0) facts.push({ label: "prep", value: ((recipe.prep_time!) === 1 ? `${recipe.prep_time!} min` : `${recipe.prep_time!} min`) });
  if ((recipe.cook_time || 0) > 0) facts.push({ label: "cook", value: ((recipe.cook_time!) === 1 ? `${recipe.cook_time!} min` : `${recipe.cook_time!} min`) });
  if (!facts.length && (recipe.total_time || 0) > 0) facts.push({ label: "total", value: ((recipe.total_time!) === 1 ? `${recipe.total_time!} min` : `${recipe.total_time!} min`) });
  if (recipe.difficulty) facts.push({ label: '', value: recipe.difficulty });

  // The pill's second half: what to buy, else what to check, else nothing.
  const pillTail = p.counts.buy > 0 ? ((p.counts.buy) === 1 ? `${p.counts.buy} to buy` : `${p.counts.buy} to buy`)
    : p.counts.check > 0 ? ((p.counts.check) === 1 ? `${p.counts.check} to check` : `${p.counts.check} to check`) : '';

  const miniBtn: React.CSSProperties = {
    width: 44, height: 44, borderRadius: '50%', border: `1px solid ${colors.border}`, background: colors.card, color: colors.textSecondary,
    display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexShrink: 0,
  };
  const dot = <span aria-hidden="true" className="pp-rd-dot" style={{ background: colors.borderDark }} />;

  return (
    <header className={`pp-rd-hero${hasPic ? ' has-pic' : ''}`}>
      {hasPic && (
        <div className="pp-rd-hero-pic">
          <img src={recipe.image_url!} alt="" />
        </div>
      )}

      <div className="pp-rd-hero-words">
        <button type="button" className="pp-rd-back" onClick={p.onBack} aria-label="Back to recipes"
          style={{ ['--pp-rd-chip' as string]: chip, color: colors.textSecondary }}>
          <ArrowLeft size={16} aria-hidden="true" /> <span className="pp-rd-back-label">Back to recipes</span>
        </button>

        {eyebrow && <span translate="no" style={{ fontSize: 13, color: colors.warningText }}>{eyebrow}</span>}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <h1 translate="no" className="pp-rd-title" style={{ color: colors.textPrimary }}>{recipe.name}</h1>
        </div>
        {recipe.description && <p translate="no" style={{ margin: 0, fontSize: 17, lineHeight: 1.55, color: colors.textSecondary, maxWidth: '56ch', textWrap: 'pretty' }}>{recipe.description}</p>}
        <span style={{ fontSize: 13, color: colors.textTertiary }}>
          {source}
          {times > 0 && <> · {((times) === 1 ? `Cooked once` : `Cooked ${times} times`)}</>}
          {recipe.last_cooked && <> · {`Last made ${format.date(new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(recipe.last_cooked) ? recipe.last_cooked : `${recipe.last_cooked}Z`),   /* the server sends UTC without a zone */ { month: 'short', day: 'numeric' })}`}</>}
        </span>

        {facts.length > 0 && (
          <div className="pp-rd-factline" style={{ color: colors.textSecondary }}>
            {facts.map((f, i) => (
              <span key={f.label + f.value} style={{ display: 'contents' }}>
                {i > 0 && dot}
                <span><b translate="no" style={{ color: colors.textPrimary }}>{f.value}</b>{f.label && <> {f.label}</>}</span>
              </span>
            ))}
          </div>
        )}

        {(recipe.servings || 0) > 0 && (
          <div className="pp-rd-serves" role="group" aria-label="Serves" style={{ color: colors.textSecondary }}>
            <span>Serves</span>
            <button type="button" aria-label="Fewer servings" disabled={p.servings <= 1} onClick={() => p.onServings(Math.max(1, p.servings - 1))} style={{ ...miniBtn, opacity: p.servings <= 1 ? 0.5 : 1 }}><Minus size={16} aria-hidden="true" /></button>
            <b aria-live="polite" style={{ minWidth: 20, textAlign: 'center', color: colors.textPrimary, fontVariantNumeric: 'tabular-nums' }}>{format.number(p.servings)}</b>
            <button type="button" aria-label="More servings" onClick={() => p.onServings(p.servings + 1)} style={miniBtn}><Plus size={16} aria-hidden="true" /></button>
            {p.scaled && (
              <button type="button" onClick={p.onSaveScaled} disabled={p.savingScale} style={{ minHeight: 44, padding: '0 8px', background: 'none', border: 0, color: colors.primary, fontWeight: 600, fontSize: 14, cursor: 'pointer' }}>
                {p.savingScale ? "Saving…" : "Save copy"}
              </button>
            )}
          </div>
        )}

        {p.ready !== null && (
          <div className="pp-rd-pill" data-testid="pantry-pill" style={{ background: colors.accentBg, color: colors.textSecondary }}>
            <FillRing value={p.ready / 100} size={28} stroke={4} track={colors.borderDark} color={colors.primary} label={`${p.ready}% of this recipe is in your pantry`} />
            <span>
              <b style={{ color: colors.textPrimary, fontVariantNumeric: 'tabular-nums' }}><Count value={p.ready} format={n => `${Math.round(n)}%`} /></b>
              {' '}{"in your pantry"}{pillTail && <> · {pillTail}</>}
            </span>
          </div>
        )}

        {/* On a phone both move to the bar at the bottom of the screen (RecipeDetailView's .pp-rd-startbar). */}
        <div className="pp-rd-actions">
          <FavoriteButton favorite={p.favorite} colors={colors} onToggle={p.onToggleFavorite} />
          <button type="button" onClick={p.onStartCooking} style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 48, padding: '0 24px', borderRadius: 999, background: colors.primary, color: colors.onPrimary, border: 0, fontWeight: 600, fontSize: 16, cursor: 'pointer', whiteSpace: 'nowrap' }}>
            <ChefHat size={20} aria-hidden="true" /> Start cooking
          </button>
        </div>
      </div>
    </header>
  );
}
