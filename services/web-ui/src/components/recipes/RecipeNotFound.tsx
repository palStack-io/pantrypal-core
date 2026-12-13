import { ArrowLeft, ChefHat } from 'lucide-react';
import { getColors } from '../../colors';

/** A recipe link to one that was deleted, or never existed: the page used to show its loading skeleton forever. */
export function RecipeNotFound({ colors, onBack }: { colors: ReturnType<typeof getColors>; onBack: () => void }) {
  return (
    <div role="status" style={{ maxWidth: 480, margin: '64px auto', padding: '0 24px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12, textAlign: 'center' }}>
      <span aria-hidden="true" style={{ width: 56, height: 56, borderRadius: '50%', background: colors.accentBg, color: colors.primary, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><ChefHat size={28} /></span>
      <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700, color: colors.textPrimary }}>This recipe isn't here</h1>
      <p style={{ margin: 0, fontSize: 16, color: colors.textSecondary }}>It may have been deleted, or the link is not quite right.</p>
      <button type="button" onClick={onBack} style={{ marginTop: 8, display: 'flex', alignItems: 'center', gap: 8, minHeight: 44, padding: '0 18px', borderRadius: 10, background: 'none', border: `1px solid ${colors.borderDark}`, color: colors.textPrimary, fontWeight: 600, fontSize: 14, cursor: 'pointer' }}>
        <ArrowLeft size={16} aria-hidden="true" /> Back to recipes
      </button>
    </div>
  );
}
