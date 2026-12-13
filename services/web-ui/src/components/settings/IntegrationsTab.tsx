/**
 * Recipe integrations (Core): connect the server to your own Mealie or Tandoor, so their recipes show in pantryPal.
 * One integration per server, set by an admin. Moved out of Core's old SettingsPage onto the hosted Settings pieces.
 */
import { useEffect, useState, type FormEvent } from 'react';
import { CheckCircle, Plug, Trash2 } from 'lucide-react';
import { getRecipeIntegration, createRecipeIntegration, deleteRecipeIntegration } from '../../api';
import { useDialog } from '../DialogProvider';
import { apiErrorMessage } from '../../utils/apiError';
import { spacing, borderRadius } from '../../colors';
import { SettingsSection, Toggle, useSettingsStyles } from './index';
import StatusLine from './StatusLine';

type Provider = 'mealie' | 'tandoor';
interface IntegrationState {
  configured?: boolean;
  provider?: Provider;
  server_url?: string;
  total_recipes_imported?: number;
  last_sync?: string | null;
}

const PROVIDER_NAME: Record<Provider, string> = { mealie: 'Mealie', tandoor: 'Tandoor' };

export function IntegrationsTab({ isAdmin }: { isAdmin: boolean }) {
  const ss = useSettingsStyles();
  const { colors } = ss;
  const dialog = useDialog();
  const [integration, setIntegration] = useState<IntegrationState | null>(null);
  const [provider, setProvider] = useState<Provider>('mealie');
  const [serverUrl, setServerUrl] = useState('');
  const [apiToken, setApiToken] = useState('');
  const [importImages, setImportImages] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const load = async () => {
    try {
      const data = (await getRecipeIntegration()) as IntegrationState;
      setIntegration(data);
      if (data?.configured) {
        if (data.provider) setProvider(data.provider);
        setServerUrl(data.server_url ?? '');
      }
    } catch {
      setIntegration(null);
    }
  };
  useEffect(() => { void load(); }, []);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      await createRecipeIntegration({ provider, server_url: serverUrl, api_token: apiToken, import_images: importImages } as never);
      setApiToken('');
      setMessage({ ok: true, text: `Connected to ${PROVIDER_NAME[provider]}.` });
      await load();
    } catch (err) {
      setMessage({ ok: false, text: apiErrorMessage(err, 'We could not connect to that server. Check the address and the token.') });
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!await dialog.confirm('Your imported recipes stay; only the connection is removed.', { title: 'Remove the integration?', confirmLabel: 'Remove', icon: '🗑️' })) return;
    setBusy(true);
    setMessage(null);
    try {
      await deleteRecipeIntegration();
      setIntegration(null);
      setServerUrl('');
      setApiToken('');
      setMessage({ ok: true, text: 'Integration removed.' });
    } catch (err) {
      setMessage({ ok: false, text: apiErrorMessage(err, 'We could not remove the integration. Try again in a moment.') });
    } finally {
      setBusy(false);
    }
  };

  const connected = !!integration?.configured;
  return (
    <SettingsSection icon={Plug} title="Recipe integrations"
      description={isAdmin ? 'Connect to your Mealie or Tandoor recipe manager to bring its recipes into pantryPal.' : 'An admin connects this server to Mealie or Tandoor.'}>
      {connected && (
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: spacing.md, padding: spacing.md, borderRadius: borderRadius.md, border: `1px solid ${colors.border}`, marginBottom: spacing.lg }}>
          <div style={{ fontSize: '14px', color: colors.textPrimary, lineHeight: 1.6 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 600 }}>
              <CheckCircle size={16} color={colors.success} aria-hidden="true" /> Connected to {PROVIDER_NAME[integration!.provider ?? 'mealie']}
            </div>
            <div style={{ color: colors.textSecondary }}>Server: <span translate="no">{integration!.server_url}</span></div>
            <div style={{ color: colors.textSecondary }}>Recipes imported: {integration!.total_recipes_imported ?? 0}</div>
            {integration!.last_sync && <div style={{ color: colors.textSecondary }}>Last sync: {new Date(integration!.last_sync).toLocaleString()}</div>}
          </div>
          {isAdmin && (
            <button type="button" onClick={remove} disabled={busy} style={ss.secondaryBtn}>
              <Trash2 size={16} aria-hidden="true" /> Remove
            </button>
          )}
        </div>
      )}

      {!connected && !isAdmin && (
        <p style={{ margin: 0, fontSize: '14px', color: colors.textSecondary }}>Not connected yet. An admin can connect Mealie or Tandoor here.</p>
      )}

      {isAdmin && (
        <form onSubmit={save}>
          <div role="radiogroup" aria-label="Recipe manager" style={{ display: 'flex', gap: spacing.sm, marginBottom: spacing.lg }}>
            {(['mealie', 'tandoor'] as Provider[]).map((p) => (
              <button key={p} type="button" role="radio" aria-checked={provider === p} onClick={() => setProvider(p)}
                style={{ ...ss.secondaryBtn, ...(provider === p ? { background: colors.primary, color: colors.onPrimary, borderColor: colors.primary } : {}) }}>
                {PROVIDER_NAME[p]}
              </button>
            ))}
          </div>
          <label style={ss.label} htmlFor="integration-url">Server address</label>
          <input id="integration-url" type="url" required value={serverUrl} onChange={(e) => setServerUrl(e.target.value)} placeholder="http://your-server:9000" style={{ ...ss.input, marginBottom: spacing.md }} />
          <label style={ss.label} htmlFor="integration-token">API token</label>
          <input id="integration-token" type="password" required={!connected} value={apiToken} onChange={(e) => setApiToken(e.target.value)}
            placeholder={connected ? 'Enter a new token to replace the saved one' : 'Your API token'} autoComplete="off" style={{ ...ss.input, marginBottom: spacing.md }} />
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md, marginBottom: spacing.lg }}>
            <span style={{ fontSize: '14px', color: colors.textPrimary }}>Import recipe pictures</span>
            <Toggle label="Import recipe pictures" checked={importImages} onChange={setImportImages} />
          </div>
          <button type="submit" disabled={busy} style={{ ...ss.primaryBtn, opacity: busy ? 0.6 : 1 }}>
            {busy ? 'Saving…' : connected ? 'Update connection' : 'Connect'}
          </button>
          {message && <StatusLine message={message.text} okWhen={() => message.ok} />}

          <div style={{ marginTop: spacing.xl, paddingTop: spacing.lg, borderTop: `1px solid ${colors.border}`, fontSize: '14px', color: colors.textSecondary, lineHeight: 1.6 }}>
            <p style={{ margin: `0 0 ${spacing.sm}`, fontWeight: 600, color: colors.textPrimary }}>Where to find the token</p>
            <p style={{ margin: 0 }}><strong>Mealie:</strong> your profile, then API Tokens, then Create API Token.</p>
            <p style={{ margin: 0 }}><strong>Tandoor:</strong> Settings, then API Tokens, then create a new token.</p>
          </div>
        </form>
      )}
    </SettingsSection>
  );
}

export default IntegrationsTab;
