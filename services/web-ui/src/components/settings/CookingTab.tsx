import { useEffect, useState } from 'react';
import { ChefHat } from 'lucide-react';
import { getColors, spacing } from '../../colors';
import { useTheme } from '../../context/ThemeContext';
import { getCookingPreferences, updateCookingPreferences } from '../../api';
import { useToast } from '../Toast';
import { SettingsSection, useSettingsStyles } from './index';
import { ALLERGEN_CHOICES, DIET_CHOICES } from '../../utils/cookingOptions';
import { apiErrorMessage } from '../../utils/apiError';

/**
 * Your allergens and diet (catch-up Task 12; hosted's Cooking tab without its AI-only parts). The meal planner leaves out
 * a recipe with ANYONE's allergen in the household, and your own diet when you ask. Only what the planner can check by
 * ingredient is offered here; it is a keyword check, not a guarantee.
 */
const ALLERGENS = ALLERGEN_CHOICES;
const DIETS = DIET_CHOICES;

export function CookingTab() {
  const { isDark, highContrast } = useTheme();
  const colors = getColors(isDark, highContrast);
  const ss = useSettingsStyles();
  const toast = useToast();
  const [allergens, setAllergens] = useState<string[] | null>(null);
  const [dietary, setDietary] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let off = false;
    getCookingPreferences()
      .then(p => { if (!off) { setAllergens(p.allergens || []); setDietary(p.dietary || []); } })
      .catch(() => { if (!off) setFailed(true); });   // never an empty form: Save would wipe what is kept
    return () => { off = true; };
  }, []);

  if (failed) {
    return (
      <SettingsSection icon={ChefHat} title="Allergies and diet" description="We couldn't load your allergies and diet. Reload the page to try again.">
        <span />
      </SettingsSection>
    );
  }
  if (allergens === null) return null;

  const toggle = (list: string[], set: (v: string[]) => void, value: string) =>
    set(list.includes(value) ? list.filter(v => v !== value) : [...list, value]);

  const chips = (options: [string, string][], list: string[], set: (v: string[]) => void, group: string) => (
    <div role="group" aria-label={group} style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
      {options.map(([value, label]) => {
        const on = list.includes(value);
        return (
          <button key={value} type="button" aria-pressed={on} onClick={() => toggle(list, set, value)}
            style={{ minHeight: '44px', padding: '6px 14px', borderRadius: '22px', border: `1px solid ${on ? colors.primary : colors.border}`,
              background: on ? colors.primary : 'none', color: on ? colors.onPrimary : colors.textSecondary, cursor: 'pointer',
              fontSize: '13px', fontFamily: 'inherit' }}>
            {label}
          </button>
        );
      })}
    </div>
  );

  const save = async () => {
    setSaving(true);
    try {
      await updateCookingPreferences({ allergens, dietary });
      toast.success("Saved.");
    } catch (err) {
      toast.error(apiErrorMessage(err, "That didn't save. Try again."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <SettingsSection icon={ChefHat} title="Allergies and diet"
      description="Meal plan suggestions leave out recipes with anyone's allergen in your household, and your own diet. It checks ingredient names, so it can miss things: read the recipe.">
      <div style={{ marginBottom: spacing.lg }}>
        <div style={{ fontWeight: 600, color: colors.textPrimary, marginBottom: '10px', fontSize: '14px' }}>Allergies</div>
        {chips(ALLERGENS, allergens, setAllergens, 'Allergies')}
      </div>
      <div style={{ marginBottom: spacing.lg }}>
        <div style={{ fontWeight: 600, color: colors.textPrimary, marginBottom: '10px', fontSize: '14px' }}>Diet</div>
        {chips(DIETS, dietary, setDietary, 'Diet')}
      </div>
      <button type="button" onClick={() => void save()} disabled={saving}
        style={{ ...ss.primaryBtn, opacity: saving ? 0.7 : 1, cursor: saving ? 'not-allowed' : 'pointer' }}>
        {saving ? "Saving…" : "Save"}
      </button>
    </SettingsSection>
  );
}

export default CookingTab;
