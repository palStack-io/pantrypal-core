import { useDocumentTitle } from '../utils/useDocumentTitle';
import { useNavigate } from 'react-router-dom';
import { Compass } from 'lucide-react';
import { getColors, spacing, borderRadius, getGradient } from '../colors';
import { useTheme } from '../context/ThemeContext';

/**
 * `signedOut` exists because a signed-out visitor hitting an unknown URL used
 * to be shown the sign-in page with no indication the route was wrong -- the
 * catch-all rendered LandingPage for every path. They would sign in, land on
 * the pantry, and never learn their link was bad.
 */
export function NotFoundPage({ signedOut = false }: { signedOut?: boolean }) {
  const navigate = useNavigate();
  const { isDark, highContrast } = useTheme();
  useDocumentTitle("We can't find that page");
  const colors = getColors(isDark, highContrast);
  const gradient = getGradient(isDark);

  return (
    <div style={{ padding: spacing.xl, display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '70vh' }}>
      <div style={{ textAlign: 'center', maxWidth: '420px' }}>
        <div style={{
          width: '64px', height: '64px', borderRadius: borderRadius.full, margin: '0 auto',
          background: colors.accentBg, display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}>
          <Compass size={30} color={colors.primary} />
        </div>
        <h1 style={{ margin: `${spacing.lg} 0 ${spacing.sm}`, fontSize: '28px', fontWeight: 'bold', color: colors.textPrimary }}>
          We can't find that page
        </h1>
        <p style={{ margin: 0, color: colors.textSecondary, fontSize: '15px', lineHeight: 1.5 }}>
          {signedOut
            ? "This page doesn’t exist or may have moved. Sign in to get back to your pantry."
            : "This page doesn’t exist or may have moved. Let’s get you back to your pantry."}
        </p>
        <button
          onClick={() => navigate(signedOut ? '/' : '/inventory')}
          style={{
            marginTop: spacing.xl, padding: '12px 24px', border: 'none', borderRadius: borderRadius.full,
            background: gradient.primary, color: colors.onPrimary, fontSize: '15px', fontWeight: '600', cursor: 'pointer', minHeight: '44px',
          }}
        >
          {signedOut ? "Go to sign in" : "Back to inventory"}
        </button>
      </div>
    </div>
  );
}

export default NotFoundPage;
