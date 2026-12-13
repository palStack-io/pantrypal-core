import { getColors, spacing, borderRadius } from '../../colors';
import { useTheme } from '../../context/ThemeContext';
import { SettingsSection, useSettingsStyles } from './index';
import { UserRound } from 'lucide-react';
import { initialsOf } from '../../utils/initials';
import StatusLine from './StatusLine';

interface ProfileTabProps {
  profile: { username: string; email: string; full_name: string };
  setProfile: (p: any) => void;
  profileMessage: string;
  profileLoading: boolean;
  handleUpdateProfile: (e: any) => void;
  /** The email currently active on the account (server truth). */
  serverEmail?: string;
  /** A staged, unconfirmed email change awaiting verification, if any. */
  pendingEmail?: string | null;
  /** Owner/admin/member in the active pantry, for the identity line. */
}

export function ProfileTab({ profile, setProfile, profileMessage, profileLoading, handleUpdateProfile, serverEmail, pendingEmail }: ProfileTabProps) {
  const { isDark, highContrast } = useTheme();
  const colors = getColors(isDark, highContrast);
  const ss = useSettingsStyles();
  const showPendingEmail = !!pendingEmail && pendingEmail !== serverEmail;
  return (
    <SettingsSection icon={UserRound} title="Profile" description="Your account name and contact details.">
      {/* The one page whose job is your identity had no avatar, while the login
          persona picker drew initials for the same people. Same helper now. */}
      <div style={{ display: 'flex', alignItems: 'center', gap: spacing.lg, marginBottom: spacing.xl, paddingBottom: spacing.lg, borderBottom: `1px solid ${colors.border}` }}>
        <div aria-hidden="true" style={{
          width: '56px', height: '56px', flex: '0 0 56px', borderRadius: borderRadius.full,
          background: `linear-gradient(135deg, ${colors.primary}, ${colors.primaryDark})`,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          color: '#fff', fontSize: '20px', fontWeight: 700, letterSpacing: '-0.02em',
        }}>
          {initialsOf(profile.full_name || profile.username)}
        </div>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: '18px', fontWeight: 600, color: colors.textPrimary, letterSpacing: '-0.01em' }}>
            <span translate="no">{profile.full_name || profile.username}</span>
          </div>
          <div style={{ fontSize: '13px', color: colors.textSecondary, marginTop: '2px' }}>
            <span translate="no">@{profile.username}</span>
          </div>
        </div>
      </div>
      <form onSubmit={handleUpdateProfile}>
        <div style={{ marginBottom: spacing.lg }}>
          <label style={ss.label}>Username</label>
          <input
            type="text"
            value={profile.username}
            onChange={(e) => setProfile({ ...profile, username: e.target.value })}
            placeholder="username"
            minLength={3}
            style={ss.input}
          />
          <p style={ss.help}>Minimum 3 characters.</p>
        </div>

        <div style={{ marginBottom: spacing.lg }}>
          <label style={ss.label}>Email address</label>
          <input
            type="email"
            value={profile.email}
            onChange={(e) => setProfile({ ...profile, email: e.target.value })}
            placeholder="your.email@example.com"
            style={ss.input}
          />
          {showPendingEmail && (
            <div
              role="status"
              style={{
                marginTop: spacing.sm,
                padding: `${spacing.sm} ${spacing.md}`,
                background: colors.warningBg,
                border: `1px solid ${colors.warning}`,
                borderRadius: borderRadius.md,
                fontSize: '13px',
                lineHeight: 1.5,
                color: colors.warningText,
              }}
            >
              <>Verifying <strong translate="no">{pendingEmail}</strong> — check that inbox to confirm the change. Your current email ({serverEmail}) stays active until you do.</>
            </div>
          )}
        </div>

        <div style={{ marginBottom: spacing.lg }}>
          <label style={ss.label}>Full name</label>
          <input
            type="text"
            value={profile.full_name}
            onChange={(e) => setProfile({ ...profile, full_name: e.target.value })}
            placeholder="John Doe"
            style={ss.input}
          />
        </div>

        {profileMessage && <StatusLine message={profileMessage} />}

        <button
          type="submit"
          disabled={profileLoading}
          style={{ ...ss.primaryBtn, opacity: profileLoading ? 0.6 : 1, cursor: profileLoading ? 'not-allowed' : 'pointer' }}
        >
          {profileLoading ? "Saving…" : "Save changes"}
        </button>
      </form>
    </SettingsSection>
  );
}
