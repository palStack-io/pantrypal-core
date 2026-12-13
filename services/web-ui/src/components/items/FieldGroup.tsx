import { type ReactNode } from 'react';
import { getColors, spacing, typography } from '../../colors';
import { useTheme } from '../../context/ThemeContext';

/**
 * A named group of fields inside the item form.
 *
 * The add/edit forms were eleven fields in one flat stack, which weighted
 * "Package Unit" exactly the same as "Name". Three plain-language groups —
 * what it is, where it lives, how long you've got — give the form a shape you
 * can skim, and make the packaging fields obviously optional by putting them
 * behind a disclosure instead of inline.
 */
export function FieldGroup({ title, children }: { title: string; children: ReactNode }) {
  const { isDark, highContrast } = useTheme();
  const colors = getColors(isDark, highContrast);
  return (
    <div style={{ marginBottom: spacing.lg }}>
      <div style={{
        fontSize: typography.size.sm,
        fontWeight: typography.weight.semibold,
        color: colors.textSecondary,
        marginBottom: spacing.sm,
      }}>
        {title}
      </div>
      {children}
    </div>
  );
}

export default FieldGroup;
