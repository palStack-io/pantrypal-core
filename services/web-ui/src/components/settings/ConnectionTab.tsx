/**
 * Connection (Core): which pantryPal server this browser talks to, and an optional API key for this tab.
 * The web app normally talks to the server that serves it; this is for pointing it at another one.
 * Moved out of Core's old SettingsPage onto the hosted Settings pieces; same behaviour.
 */
import { useState } from 'react';
import { Globe } from 'lucide-react';
import { getApiBaseUrlFromStorage, removeApiBaseUrl, setApiBaseUrl, setApiKey } from '../../api';
import { useToast } from '../Toast';
import { spacing } from '../../colors';
import { SettingsSection, Toggle, useSettingsStyles } from './index';

export function ConnectionTab() {
  const ss = useSettingsStyles();
  const { colors } = ss;
  const toast = useToast();
  const [apiUrl, setApiUrl] = useState(getApiBaseUrlFromStorage());
  const [useKey, setUseKey] = useState(false);
  const [key, setKey] = useState('');
  const [testing, setTesting] = useState(false);

  const clean = () => apiUrl.trim().replace(/\/+$/, '').replace(/^(https?:\/\/)+(https?:\/\/)+/gi, '$1');

  const test = async () => {
    setTesting(true);
    try {
      const base = clean() || window.location.origin;
      const data = await (await fetch(`${base}/health`)).json();
      if (data.status === 'healthy') toast.success('Connected. The server is healthy and answering.');
      else toast.warning('The server answered, but says it is not healthy.');
    } catch {
      toast.error('Cannot reach that server. Check the address and that pantryPal is running there.');
    } finally {
      setTesting(false);
    }
  };

  const save = () => {
    const url = clean();
    if (url && !/^https?:\/\//.test(url)) { toast.error('The address must start with http:// or https://'); return; }
    if (url) setApiBaseUrl(url); else removeApiBaseUrl();
    setApiKey(useKey && key.trim() ? key.trim() : null);   // kept in memory for this tab only
    setKey('');
    toast.success('Saved. Refresh the page for a new server address to take effect. An API key is kept for this tab only.');
  };

  return (
    <SettingsSection icon={Globe} title="Connection" description="Which pantryPal server this browser uses. Leave it empty to use the server this page came from.">
      <label style={ss.label} htmlFor="conn-url">Server address</label>
      <input id="conn-url" type="url" value={apiUrl} onChange={(e) => setApiUrl(e.target.value)} placeholder={window.location.origin} style={{ ...ss.input, marginBottom: spacing.md }} />
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md, marginBottom: spacing.md }}>
        <span style={{ fontSize: '14px', color: colors.textPrimary }}>Use an API key</span>
        <Toggle label="Use an API key" checked={useKey} onChange={setUseKey} />
      </div>
      {useKey && (
        <>
          <label style={ss.label} htmlFor="conn-key">API key</label>
          <input id="conn-key" type="password" value={key} onChange={(e) => setKey(e.target.value)} autoComplete="off" style={{ ...ss.input, marginBottom: spacing.sm }} />
          <p style={ss.help}>Kept for this tab only, never written to the browser's storage.</p>
        </>
      )}
      <div style={{ display: 'flex', gap: spacing.sm, marginTop: spacing.md, flexWrap: 'wrap' }}>
        <button type="button" onClick={test} disabled={testing} style={ss.secondaryBtn}>{testing ? 'Testing…' : 'Test connection'}</button>
        <button type="button" onClick={save} style={ss.primaryBtn}>Save</button>
        <button type="button" onClick={() => { removeApiBaseUrl(); setApiUrl(''); toast.success('Back to this page\'s own server. Refresh the page to use it.'); }} style={ss.secondaryBtn}>Reset to default</button>
      </div>
    </SettingsSection>
  );
}

export default ConnectionTab;
