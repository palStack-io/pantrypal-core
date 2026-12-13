import { getColors, spacing } from '../colors';
import { useTheme } from '../context/ThemeContext';

/**
 * "pantryPal is part of palStack.io": a slim footer at the end of every signed-in page. Quiet: small type in the
 * secondary colour, links open a new tab. On Core it links the documentation and the source code; hosted's privacy
 * policy and support address cover palStack's own servers, not this one.
 *
 * Ported from pantrypal_premium 6d1214c: services/web-ui/src/components/PalstackFooter.tsx.
 */

export function PalstackFooter() {
  const { isDark, highContrast } = useTheme();
  const colors = getColors(isDark, highContrast);
  const link = { color: colors.textSecondary, textDecoration: 'none', minHeight: '44px', display: 'inline-flex', alignItems: 'center', padding: '0 6px' } as const;
  const ext = { target: '_blank', rel: 'noopener noreferrer' } as const;
  return (
    <footer role="contentinfo" style={{ marginTop: spacing.xxl, padding: `${spacing.md} ${spacing.xl} 88px`, /* 88px: room under the docked Add buttons, which sit bottom right */ borderTop: `1px solid ${colors.border}`, display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: `0 ${spacing.lg}`, fontSize: '13px', color: colors.textSecondary }}>
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
        <img src="/palstack-128.png" alt="" width={20} height={20} style={{ borderRadius: '5px' }} onError={(e) => { e.currentTarget.style.display = 'none'; }} />
        <span>
          pantryPal is part of{' '}
          <a href="https://palstack.io" {...ext} style={{ ...link, padding: 0, color: colors.textPrimary, fontWeight: 600 }} translate="no">palStack.io</a>
        </span>
      </span>
      <nav aria-label="palStack" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', marginLeft: '-6px' }}>
        <a href="https://palstack.io/pantrypal/docs" {...ext} style={link}>Documentation</a>
        <a href="https://github.com/palStack-io/pantrypal-core" {...ext} style={link}>Source code</a>
      </nav>
    </footer>
  );
}

export default PalstackFooter;
