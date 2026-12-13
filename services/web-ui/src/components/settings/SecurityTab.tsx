import { useId } from 'react';
import { getColors, spacing, borderRadius } from '../../colors';
import { useTheme } from '../../context/ThemeContext';
import { Toggle, SettingsSection, SettingRow, useSettingsStyles } from './index';
import { PasskeysSection } from './PasskeysSection';
import { Eye, EyeOff, KeyRound } from 'lucide-react';
import StatusLine from './StatusLine';

interface SecurityTabProps {
  passwordData: any;
  setPasswordData: (p: any) => void;
  showPasswords: any;
  setShowPasswords: (p: any) => void;
  passwordMessage: string;
  passwordLoading: boolean;
  handleChangePassword: (e: any) => void;
}

export function SecurityTab({
  passwordData,
  setPasswordData,
  showPasswords,
  setShowPasswords,
  passwordMessage,
  passwordLoading,
  handleChangePassword,
}: SecurityTabProps) {
  const fid = useId();
  const { isDark, highContrast } = useTheme();
  const colors = getColors(isDark, highContrast);
  const ss = useSettingsStyles();
  const passwordFields = [
    { key: 'current', label: "Current password", placeholder: "Enter current password", field: 'current_password' },
    { key: 'new', label: "New password", placeholder: "Enter new password (min 8 chars)", field: 'new_password' },
    { key: 'confirm', label: "Confirm new password", placeholder: "Confirm new password", field: 'confirm_password' },
  ];

  return (
    <>
    <SettingsSection icon={KeyRound} title="Change password" description="Use at least 8 characters. You'll stay signed in after changing it.">
      <form onSubmit={handleChangePassword}>
        {passwordFields.map(({ key, label, placeholder, field }) => (
          <div key={key} style={{ marginBottom: spacing.lg }}>
            <label htmlFor={`${fid}-${key}`} style={ss.label}>{label}</label>
            <div style={{ position: 'relative' }}>
              <input
                id={`${fid}-${key}`}
                type={showPasswords[key] ? 'text' : 'password'}
                value={passwordData[field]}
                onChange={(e) => setPasswordData({ ...passwordData, [field]: e.target.value })}
                placeholder={placeholder}
                autoComplete={key === 'current' ? 'current-password' : 'new-password'}
                style={{ ...ss.input, paddingRight: '44px' }}
              />
              <button
                type="button"
                onClick={() => setShowPasswords(p => ({ ...p, [key]: !p[key] }))}
                aria-label={showPasswords[key] ? `Hide ${label}` : `Show ${label}`}
                aria-pressed={!!showPasswords[key]}
                style={{ position: 'absolute', right: '4px', top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', fontSize: '16px', color: colors.textSecondary, padding: 0, minWidth: '32px', minHeight: '32px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
              >
                {showPasswords[key] ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
              </button>
            </div>
          </div>
        ))}

        {passwordMessage && <StatusLine message={passwordMessage} />}

        <button
          type="submit"
          disabled={passwordLoading}
          style={{ ...ss.primaryBtn, opacity: passwordLoading ? 0.6 : 1, cursor: passwordLoading ? 'not-allowed' : 'pointer' }}
        >
          {passwordLoading ? "Changing…" : "Change password"}
        </button>
      </form>

    </SettingsSection>

    <PasskeysSection />
    </>
  );
}
