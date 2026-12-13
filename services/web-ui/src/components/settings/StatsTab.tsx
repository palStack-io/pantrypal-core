import { Users, Activity, Shield, BarChart3 } from 'lucide-react';
import { getColors, spacing, borderRadius } from '../../colors';
import { useTheme } from '../../context/ThemeContext';
import EmptyState from '../EmptyState';
import { SettingsSection } from './index';

interface StatsTabProps {
  stats: any;
  adminLoading: boolean;
  loadUsers: () => void;
  loadStats: () => void;
}

export function StatsTab({ stats, adminLoading, loadUsers, loadStats }: StatsTabProps) {
  const { isDark, highContrast } = useTheme();
  const colors = getColors(isDark, highContrast);
  return (
    // The title inside its card, like every other Settings tab (PANTRY-W-08, 2026-11-17).
    <SettingsSection icon={BarChart3} title="Server statistics">

      {/* Statistics Grid */}
      {stats && (
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
          gap: spacing.md,
          marginBottom: spacing.lg,
        }}>
          <div style={{
            background: colors.card,
            padding: spacing.xl,
            borderRadius: borderRadius.lg,
            boxShadow: '0 2px 8px rgba(0,0,0,0.05)',
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <p style={{ margin: 0, fontSize: '14px', color: colors.textSecondary }}>Total users</p>
                <p style={{ margin: '8px 0 0 0', fontSize: '28px', fontWeight: 'bold', color: colors.textPrimary }}>
                  {stats.total_users}
                </p>
              </div>
              <Users size={48} color={colors.primary} />
            </div>
          </div>

          <div style={{
            background: colors.card,
            padding: spacing.xl,
            borderRadius: borderRadius.lg,
            boxShadow: '0 2px 8px rgba(0,0,0,0.05)',
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <p style={{ margin: 0, fontSize: '14px', color: colors.textSecondary }}>Active users</p>
                <p style={{ margin: '8px 0 0 0', fontSize: '28px', fontWeight: 'bold', color: '#10b981' }}>
                  {stats.active_users}
                </p>
              </div>
              <Activity size={48} color="#10b981" />
            </div>
          </div>

          <div style={{
            background: colors.card,
            padding: spacing.xl,
            borderRadius: borderRadius.lg,
            boxShadow: '0 2px 8px rgba(0,0,0,0.05)',
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <p style={{ margin: 0, fontSize: '14px', color: colors.textSecondary }}>Inactive users</p>
                <p style={{ margin: '8px 0 0 0', fontSize: '28px', fontWeight: 'bold', color: '#ef4444' }}>
                  {stats.inactive_users}
                </p>
              </div>
              <Activity size={48} color="#ef4444" />
            </div>
          </div>

          <div style={{
            background: colors.card,
            padding: spacing.xl,
            borderRadius: borderRadius.lg,
            boxShadow: '0 2px 8px rgba(0,0,0,0.05)',
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <p style={{ margin: 0, fontSize: '14px', color: colors.textSecondary }}>Admins</p>
                <p style={{ margin: '8px 0 0 0', fontSize: '28px', fontWeight: 'bold', color: colors.primary }}>
                  {stats.admin_users}
                </p>
              </div>
              <Shield size={48} color={colors.primary} />
            </div>
          </div>
        </div>
      )}

      {/* Load Stats Button */}
      {!stats && (
        <div style={{
          background: colors.card,
          padding: spacing.xl,
          borderRadius: borderRadius.lg,
          boxShadow: '0 2px 8px rgba(0,0,0,0.05)',
          textAlign: 'center',
        }}>
          <EmptyState
            icon={BarChart3}
            size="sm"
            title="No statistics loaded yet"
            body="Server statistics are fetched on demand rather than on every page load."
            action={
              <button
                onClick={() => { loadUsers(); loadStats(); }}
                disabled={adminLoading}
                style={{
                  padding: `${spacing.sm} ${spacing.lg}`,
                  borderRadius: borderRadius.md,
                  border: 'none',
                  background: colors.primary,
                  color: colors.onPrimary,
                  fontWeight: 600,
                  fontSize: '14px',
                  fontFamily: 'inherit',
                  cursor: adminLoading ? 'not-allowed' : 'pointer',
                  opacity: adminLoading ? 0.6 : 1,
                }}
              >
                {adminLoading ? "Loading…" : "Load statistics"}
              </button>
            }
          />
        </div>
      )}
    </SettingsSection>
  );
}
