import { Users } from 'lucide-react';
import { getColors, spacing, borderRadius } from '../../colors';
import { useTheme } from '../../context/ThemeContext';
import type { User as UserType } from '../../types';
import Checkbox from '../Checkbox';
import StatusLine from './StatusLine';

interface UsersTabProps {
  currentUser?: UserType | null;
  users: any[];
  adminLoading: boolean;
  inviteFormExpanded: boolean;
  setInviteFormExpanded: (v: boolean) => void;
  inviteData: any;
  setInviteData: (v: any) => void;
  inviteMessage: string;
  setInviteMessage: (v: string) => void;
  inviteLoading: boolean;
  handleInviteUser: (e: any) => void;
  handleToggleUserStatus: (userId: any, currentStatus: any) => void;
  handleResendInvite: (userId: any, userEmail: any) => void;
  handleDeleteUser: (userId: any) => void;
}

export function UsersTab({
  currentUser,
  users,
  adminLoading,
  inviteFormExpanded,
  setInviteFormExpanded,
  inviteData,
  setInviteData,
  inviteMessage,
  setInviteMessage,
  inviteLoading,
  handleInviteUser,
  handleToggleUserStatus,
  handleResendInvite,
  handleDeleteUser,
}: UsersTabProps) {
  const { isDark, highContrast } = useTheme();
  const colors = getColors(isDark, highContrast);
  return (
    <div style={{
      background: colors.card,
      padding: spacing.xl,
      borderRadius: borderRadius.lg,
      border: `1px solid ${colors.border}`,
    }}>
      {/* User Management Header */}
      <div>
        <div style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: spacing.lg,
        }}>
          {/* Same title size as every Settings section (PANTRY-W-08, 2026-11-17); it was a bare 24px h2. */}
          <h2 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: spacing.sm, fontSize: '16px', fontWeight: 700, color: colors.textPrimary }}>
            <Users size={18} />
            User management
          </h2>
          <button
            onClick={() => setInviteFormExpanded(!inviteFormExpanded)}
            style={{
              padding: `${spacing.sm} ${spacing.md}`,
              borderRadius: borderRadius.md,
              border: `2px solid ${colors.primary}`,
              background: inviteFormExpanded ? colors.primary : 'transparent',
              color: inviteFormExpanded ? colors.textPrimary : colors.primary,
              fontWeight: '600',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: spacing.xs,
              fontSize: '14px',
            }}
          >
            {inviteFormExpanded ? "✕ Close" : "Invite user"}
          </button>
        </div>

        {/* Collapsible Invite User Form */}
        {inviteFormExpanded && (
          <div style={{
            marginBottom: spacing.lg,
            padding: spacing.lg,
            background: colors.background,
            borderRadius: borderRadius.md,
            border: `1px solid ${colors.border}`,
          }}>
            <h3 style={{ marginTop: 0, color: colors.textPrimary }}>Create new user</h3>
            <p style={{ color: colors.textSecondary, fontSize: '14px', marginBottom: spacing.md }}>
              Create a new user account for your household
            </p>

            <form onSubmit={handleInviteUser}>
              <div style={{ marginBottom: spacing.md }}>
                <label style={{
                  display: 'block',
                  marginBottom: spacing.sm,
                  fontWeight: '600',
                  color: colors.textPrimary,
                  fontSize: '14px',
                }}>
                  Username *
                </label>
                <input
                  type="text"
                  value={inviteData.username}
                  onChange={(e) => setInviteData({ ...inviteData, username: e.target.value })}
                  placeholder="username"
                  autoCapitalize="none"
                  style={{
                    width: '100%',
                    padding: spacing.md,
                    borderRadius: borderRadius.md,
                    border: `2px solid ${colors.border}`,
                    backgroundColor: colors.card,
                    color: colors.textPrimary,
                  }}
                />
              </div>

              <div style={{ marginBottom: spacing.md }}>
                <label style={{
                  display: 'block',
                  marginBottom: spacing.sm,
                  fontWeight: '600',
                  color: colors.textPrimary,
                  fontSize: '14px',
                }}>
                  Email *
                </label>
                <input
                  type="email"
                  value={inviteData.email}
                  onChange={(e) => setInviteData({ ...inviteData, email: e.target.value })}
                  placeholder="user@example.com"
                  style={{
                    width: '100%',
                    padding: spacing.md,
                    borderRadius: borderRadius.md,
                    border: `2px solid ${colors.border}`,
                    backgroundColor: colors.card,
                    color: colors.textPrimary,
                  }}
                />
              </div>

              <div style={{ marginBottom: spacing.md }}>
                <label style={{
                  display: 'block',
                  marginBottom: spacing.sm,
                  fontWeight: '600',
                  color: colors.textPrimary,
                  fontSize: '14px',
                }}>
                  Full name
                </label>
                <input
                  type="text"
                  value={inviteData.full_name}
                  onChange={(e) => setInviteData({ ...inviteData, full_name: e.target.value })}
                  placeholder="John Doe"
                  style={{
                    width: '100%',
                    padding: spacing.md,
                    borderRadius: borderRadius.md,
                    border: `2px solid ${colors.border}`,
                    backgroundColor: colors.card,
                    color: colors.textPrimary,
                  }}
                />
              </div>

              <div style={{ marginBottom: spacing.md }}>
                <div style={{
                  padding: spacing.md,
                  borderRadius: borderRadius.md,
                  border: `1.5px solid ${colors.border}`,
                  backgroundColor: colors.card,
                }}>
                  <Checkbox
                    checked={inviteData.send_welcome_email}
                    onChange={(v) => setInviteData({ ...inviteData, send_welcome_email: v })}
                    label="Send welcome email"
                    description="They'll get an email with a link to set their own password."
                  />
                </div>
              </div>

              {inviteMessage && <StatusLine message={inviteMessage} />}

              <div style={{ display: 'flex', gap: spacing.sm }}>
                <button
                  type="submit"
                  disabled={inviteLoading}
                  style={{
                    flex: 1,
                    padding: spacing.md,
                    borderRadius: borderRadius.md,
                    border: 'none',
                    background: colors.primary,
                    color: colors.onPrimary,
                    fontWeight: 'bold',
                    cursor: inviteLoading ? 'not-allowed' : 'pointer',
                    opacity: inviteLoading ? 0.6 : 1,
                    fontSize: '14px',
                  }}
                >
                  {inviteLoading ? "Creating…" : "Create user"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setInviteFormExpanded(false);
                    setInviteData({ username: '', email: '', full_name: '', send_welcome_email: true });
                    setInviteMessage('');
                  }}
                  style={{
                    padding: spacing.md,
                    borderRadius: borderRadius.md,
                    border: `2px solid ${colors.border}`,
                    background: 'transparent',
                    color: colors.textSecondary,
                    fontWeight: '600',
                    cursor: 'pointer',
                    fontSize: '14px',
                  }}
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        )}

        {adminLoading ? (
          <div style={{ textAlign: 'center', padding: spacing.xl, color: colors.textSecondary }}>
            Loading users...
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ borderBottom: `2px solid ${colors.border}` }}>
                  <th style={{ textAlign: 'left', padding: spacing.md }}>Username</th>
                  <th style={{ textAlign: 'left', padding: spacing.md }}>Email</th>
                  <th style={{ textAlign: 'left', padding: spacing.md }}>Full name</th>
                  <th style={{ textAlign: 'left', padding: spacing.md }}>Role</th>
                  <th style={{ textAlign: 'left', padding: spacing.md }}>Status</th>
                  <th style={{ textAlign: 'left', padding: spacing.md }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {users.map((user) => (
                  <tr key={user.id} style={{ borderBottom: `1px solid ${colors.border}` }}>
                    <td style={{ padding: spacing.md, fontWeight: '500' }}>{user.username}</td>
                    <td style={{ padding: spacing.md, color: colors.textSecondary }}>{user.email || '-'}</td>
                    <td style={{ padding: spacing.md, color: colors.textSecondary }}>{user.full_name || '-'}</td>
                    <td style={{ padding: spacing.md }}>
                      {user.is_admin ? (
                        <span style={{
                          padding: '4px 12px',
                          background: '#fef3c7',
                          color: '#92400e',
                          borderRadius: '9999px',
                          fontSize: '12px',
                          fontWeight: '600',
                        }}>
                          Admin
                        </span>
                      ) : (
                        <span style={{
                          padding: '4px 12px',
                          background: '#f3f4f6',
                          color: colors.textPrimary,
                          borderRadius: '9999px',
                          fontSize: '12px',
                          fontWeight: '600',
                        }}>
                          User
                        </span>
                      )}
                    </td>
                    <td style={{ padding: spacing.md }}>
                      {user.is_active ? (
                        <span style={{
                          padding: '4px 12px',
                          background: '#d1fae5',
                          color: '#065f46',
                          borderRadius: '9999px',
                          fontSize: '12px',
                          fontWeight: '600',
                        }}>
                          Active
                        </span>
                      ) : (
                        <span style={{
                          padding: '4px 12px',
                          background: '#fee2e2',
                          color: '#991b1b',
                          borderRadius: '9999px',
                          fontSize: '12px',
                          fontWeight: '600',
                        }}>
                          Disabled
                        </span>
                      )}
                    </td>
                    <td style={{ padding: spacing.md }}>
                      {user.id !== currentUser?.id && (
                        <div style={{ display: 'flex', gap: spacing.sm, flexWrap: 'wrap' }}>
                          <button
                            onClick={() => handleToggleUserStatus(user.id, user.is_active)}
                            style={{
                              padding: '6px 12px',
                              background: '#3b82f6',
                              color: '#ffffff',
                              border: 'none',
                              borderRadius: borderRadius.sm,
                              fontSize: '12px',
                              fontWeight: '600',
                              cursor: 'pointer',
                            }}
                          >
                            {user.is_active ? "Disable" : "Enable"}
                          </button>
                          {(() => {
                            const pending = !user.last_login_at;
                            return (
                              <button
                                onClick={() => handleResendInvite(user.id, user.email)}
                                title={pending
                                  ? "User has not logged in yet — send a fresh password setup link"
                                  : "User has already set up their account — resend only if they are locked out"}
                                style={{
                                  padding: '6px 12px',
                                  background: pending ? '#f59e0b' : isDark ? '#44403c' : '#e7e5e4',
                                  color: pending ? '#ffffff' : isDark ? '#a8a29e' : '#6b6460',
                                  border: 'none',
                                  borderRadius: borderRadius.sm,
                                  fontSize: '12px',
                                  fontWeight: '600',
                                  cursor: 'pointer',
                                  opacity: pending ? 1 : 0.7,
                                }}
                              >
                                {pending ? "Resend invite" : "Invite sent"}
                              </button>
                            );
                          })()}
                          <button
                            onClick={() => handleDeleteUser(user.id)}
                            style={{
                              padding: '6px 12px',
                              background: '#ef4444',
                              color: '#ffffff',
                              border: 'none',
                              borderRadius: borderRadius.sm,
                              fontSize: '12px',
                              fontWeight: '600',
                              cursor: 'pointer',
                            }}
                          >
                            Delete
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
