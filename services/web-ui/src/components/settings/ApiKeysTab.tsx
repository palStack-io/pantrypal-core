import { getColors, spacing, borderRadius } from '../../colors';
import { useTheme } from '../../context/ThemeContext';
import { Toggle, SettingsSection } from './index';
import EmptyState from '../EmptyState';
import { KeyRound } from 'lucide-react';

interface ApiKeysTabProps {
  generatedKey: any;
  setGeneratedKey: (v: any) => void;
  copyToClipboard: (text: string) => void;
  showNewKeyForm: boolean;
  setShowNewKeyForm: (v: boolean) => void;
  newKeyName: string;
  setNewKeyName: (v: string) => void;
  newKeyDescription: string;
  setNewKeyDescription: (v: string) => void;
  newKeyReadOnly: boolean;
  setNewKeyReadOnly: (v: boolean) => void;
  generateApiKey: () => void;
  loadingKeys: boolean;
  apiKeys: any[];
  formatDate: (dateString: any) => string;
  deleteApiKey: (keyId: any, keyName: any) => void;
}

export function ApiKeysTab({
  generatedKey,
  setGeneratedKey,
  copyToClipboard,
  showNewKeyForm,
  setShowNewKeyForm,
  newKeyName,
  setNewKeyName,
  newKeyDescription,
  setNewKeyDescription,
  newKeyReadOnly,
  setNewKeyReadOnly,
  generateApiKey,
  loadingKeys,
  apiKeys,
  formatDate,
  deleteApiKey,
}: ApiKeysTabProps) {
  const { isDark, highContrast } = useTheme();
  const colors = getColors(isDark, highContrast);
  return (
    <SettingsSection icon={KeyRound} title="API keys" description="Create API keys to connect external apps and integrations to your pantry.">
      <div>
        {/* Generated Key Display */}
        {generatedKey && (
          <div style={{
            backgroundColor: '#FEF3C7',
            padding: spacing.xl,
            borderRadius: borderRadius.lg,
            border: '2px solid #FCD34D',
            marginTop: spacing.lg,
          }}>
            <h3 style={{ marginTop: 0, fontSize: '18px', fontWeight: 'bold', color: colors.textPrimary }}>
              Save this key now
            </h3>
            <p style={{ fontSize: '14px', color: '#78350F', lineHeight: 1.5, marginBottom: spacing.md }}>
              This is the only time you'll see this key. Copy it and store it securely.
            </p>
            <div style={{
              backgroundColor: colors.card,
              padding: spacing.md,
              borderRadius: borderRadius.md,
              border: '1px solid #FCD34D',
              fontFamily: 'monospace',
              fontSize: '12px',
              wordBreak: 'break-all',
              marginBottom: spacing.md,
            }}>
              {generatedKey}
            </div>
            <button
              onClick={() => copyToClipboard(generatedKey)}
              style={{
                width: '100%',
                padding: spacing.md,
                borderRadius: borderRadius.md,
                border: 'none',
                backgroundColor: '#F59E0B',
                color: colors.card,
                fontWeight: '600',
                fontSize: '16px',
                cursor: 'pointer',
                marginBottom: spacing.sm,
              }}
            >
              Copy to clipboard
            </button>
            <button
              onClick={() => setGeneratedKey(null)}
              style={{
                width: '100%',
                padding: spacing.md,
                borderRadius: borderRadius.md,
                border: 'none',
                backgroundColor: '#E5E7EB',
                color: colors.textPrimary,
                fontWeight: '600',
                fontSize: '16px',
                cursor: 'pointer',
              }}
            >
              I've saved it
            </button>
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: spacing.lg }}>
          <h3 style={{ margin: 0 }}>Your API keys</h3>
          <button
            onClick={() => setShowNewKeyForm(!showNewKeyForm)}
            style={{
              padding: `${spacing.sm} ${spacing.md}`,
              borderRadius: borderRadius.md,
              border: 'none',
              backgroundColor: colors.primary,
              color: colors.onPrimary,
              fontWeight: '600',
              fontSize: '14px',
              cursor: 'pointer',
            }}
          >
            {showNewKeyForm ? "✕ Cancel" : "New key"}
          </button>
        </div>

        {showNewKeyForm && (
          <div style={{
            backgroundColor: colors.background,
            padding: spacing.md,
            borderRadius: borderRadius.md,
            marginTop: spacing.md,
          }}>
            <h3 style={{ fontSize: '16px', fontWeight: '600', color: colors.textPrimary, marginBottom: spacing.md, marginTop: 0 }}>
              Create new API key
            </h3>
            <input
              type="text"
              placeholder="Name (e.g., Home Assistant)"
              value={newKeyName}
              onChange={(e) => setNewKeyName(e.target.value)}
              style={{
                width: '100%',
                padding: spacing.md,
                borderRadius: borderRadius.md,
                border: `2px solid ${colors.border}`,
                fontSize: '16px',
                marginBottom: spacing.sm,
                backgroundColor: colors.card,
                color: colors.textPrimary,
              }}
            />
            <input
              type="text"
              placeholder="Description (optional)"
              value={newKeyDescription}
              onChange={(e) => setNewKeyDescription(e.target.value)}
              style={{
                width: '100%',
                padding: spacing.md,
                borderRadius: borderRadius.md,
                border: `2px solid ${colors.border}`,
                fontSize: '16px',
                marginBottom: spacing.sm,
                backgroundColor: colors.card,
                color: colors.textPrimary,
              }}
            />
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md, marginBottom: spacing.md }}>
              <span style={{ fontSize: '14px', color: colors.textPrimary }}>
                {"Read-only"} <span style={{ color: colors.textSecondary, fontSize: '12px' }}>— cannot add, edit, or delete items</span>
              </span>
              <Toggle label="Read-only key" checked={newKeyReadOnly} onChange={setNewKeyReadOnly} />
            </div>
            <button
              onClick={generateApiKey}
              style={{
                width: '100%',
                padding: spacing.md,
                borderRadius: borderRadius.md,
                border: 'none',
                backgroundColor: '#10B981',
                color: colors.card,
                fontWeight: '600',
                fontSize: '16px',
                cursor: 'pointer',
              }}
            >
              Generate a key
            </button>
          </div>
        )}

        {loadingKeys ? (
          <div style={{ textAlign: 'center', padding: spacing.xl, color: colors.textSecondary }}>
            Loading...
          </div>
        ) : apiKeys.length === 0 ? (
          <EmptyState
            icon={KeyRound}
            size="sm"
            title="No API keys yet"
            body="An API key lets another app read and update this pantry — Home Assistant, a script, or your own dashboard."
          />
        ) : (
          <div style={{ marginTop: spacing.sm }}>
            {apiKeys.map((key) => (
              <div key={key.id} style={{
                backgroundColor: colors.background,
                padding: spacing.md,
                borderRadius: borderRadius.md,
                marginBottom: spacing.sm,
                border: `1px solid ${colors.border}`,
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: spacing.sm }}>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: '16px', fontWeight: 'bold', color: colors.textPrimary, marginBottom: spacing.xs }}>
                      {key.name}
                    </div>
                    {key.description && (
                      <div style={{ fontSize: '14px', color: colors.textSecondary }}>
                        {key.description}
                      </div>
                    )}
                  </div>
                  <div style={{ display: 'flex', gap: spacing.sm, alignItems: 'center' }}>
                    {key.is_read_only && (
                      <div style={{
                        padding: `${spacing.sm} ${spacing.md}`,
                        borderRadius: '999px',
                        backgroundColor: '#FEF3C7',
                        fontSize: '12px',
                        fontWeight: '600',
                        color: '#92400E',
                      }}>
                        Read-only
                      </div>
                    )}
                    <div style={{
                      padding: `${spacing.sm} ${spacing.md}`,
                      borderRadius: '999px',
                      backgroundColor: key.is_active ? '#D1FAE5' : '#E5E7EB',
                      fontSize: '12px',
                      fontWeight: '600',
                      color: key.is_active ? '#065F46' : '#6B7280',
                    }}>
                      {key.is_active ? "Active" : "Revoked"}
                    </div>
                  </div>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: spacing.sm }}>
                  <div style={{ fontSize: '12px', color: colors.textSecondary }}>
                    {`Created: ${formatDate(key.created_at)}`}
                  </div>
                  <div style={{ fontSize: '12px', color: colors.textSecondary }}>
                    {`Last used: ${formatDate(key.last_used_at)}`}
                  </div>
                </div>
                <button
                  onClick={() => deleteApiKey(key.id, key.name)}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: colors.danger,
                    fontSize: '14px',
                    fontWeight: '600',
                    cursor: 'pointer',
                    padding: 0,
                  }}
                >
                  Delete
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </SettingsSection>
  );
}
