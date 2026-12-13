import { useCallback, useEffect, useId, useState, type FormEvent } from 'react';
import { Fingerprint } from 'lucide-react';
import { getColors, spacing } from '../../colors';
import { useTheme } from '../../context/ThemeContext';
import {
  addPasskey, cancelled, deviceName, listPasskeys, passkeysSupported, removePasskey, renamePasskey,
  type Passkey, type PasskeyList,
  passkeysOnServer, passkeysUnavailableReason,
} from '../../utils/passkeys';
import { SettingsSection, SettingRow, useSettingsStyles } from './index';

// Passkeys: sign in with Touch ID, Face ID, a phone or a security key (catch-up Task 14; ported from
// pantrypal_premium 6d1214c).
// Adding one asks for the password (accounts that sign in with Google or SSO: a sign-in in the last 10 minutes).

const detailOf = (err: unknown): string | undefined => {
  const d = (err as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail;
  return typeof d === 'string' ? d : (d as { message?: string } | undefined)?.message;
};

export function PasskeysSection() {
  const fid = useId();
  const { isDark, highContrast } = useTheme();
  const colors = getColors(isDark, highContrast);
  const ss = useSettingsStyles();
  const supported = passkeysSupported();
  const [serverOn, setServerOn] = useState<boolean | null>(null);
  const [data, setData] = useState<PasskeyList | null>(null);
  const [adding, setAdding] = useState(false);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [renaming, setRenaming] = useState<{ id: number; name: string } | null>(null);
  const [confirmRemove, setConfirmRemove] = useState<number | null>(null);

  const load = useCallback(async () => {
    try { setData(await listPasskeys()); } catch { setData(null); }
  }, []);
  useEffect(() => { void passkeysOnServer().then(setServerOn); }, []);
  useEffect(() => { if (supported && serverOn) void load(); }, [supported, serverOn, load]);

  // Not offered here: say why, rather than a section that silently is not there.
  const reason = serverOn === null ? null : passkeysUnavailableReason(serverOn);
  if (reason) {
    return (
      <SettingsSection icon={Fingerprint} title="Passkeys" description={reason} />
    );
  }
  if (!supported || !data) return null;

  const when = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '');

  const add = async (e?: FormEvent) => {
    e?.preventDefault();
    if (busy) return;
    setBusy(true); setError(''); setNotice('');
    try {
      await addPasskey(data.needs === 'password' ? password : null, deviceName());
      setAdding(false); setPassword('');
      setNotice("Passkey added. Next time, choose Sign in with a passkey.");
      await load();
    } catch (err) {
      if (!cancelled(err)) setError(detailOf(err) || "The passkey could not be added. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const saveName = async (e: FormEvent) => {
    e.preventDefault();
    if (!renaming || busy) return;
    setBusy(true); setError(''); setNotice('');
    try { await renamePasskey(renaming.id, renaming.name); setRenaming(null); await load(); }
    catch { setError("Could not save the name. Try again."); }
    finally { setBusy(false); }
  };

  const remove = async (p: Passkey) => {
    if (busy) return;
    setBusy(true); setError(''); setNotice('');
    try {
      await removePasskey(p.id);
      setConfirmRemove(null);
      setNotice(`${p.name} was removed.`);
      await load();
    } catch {
      setError("Could not remove the passkey. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const row = { display: 'flex', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' as const };
  // 44px targets (design standard) without changing the shared Settings buttons.
  const btn = { ...ss.secondaryBtn, minHeight: '44px' };
  const primary = { ...ss.primaryBtn, minHeight: '44px' };
  return (
    <SettingsSection icon={Fingerprint} title="Passkeys" description="Sign in with your fingerprint, face or device PIN instead of a password. Add one on each device you use.">
      <div data-testid="passkeys-section">
        {error && <p role="alert" style={{ fontSize: '13px', color: colors.danger, margin: `0 0 ${spacing.sm}` }}>{error}</p>}
        {notice && <p role="status" style={{ fontSize: '13px', color: colors.textSecondary, margin: `0 0 ${spacing.sm}` }}>{notice}</p>}

        {data.passkeys.map((p, i) => (
          <SettingRow key={p.id} label={p.name}
            description={p.last_used_at ? `Last used ${when(p.last_used_at)}` : `Added ${when(p.created_at)}`}
            last={i === data.passkeys.length - 1}>
            {renaming?.id === p.id ? (
              <form onSubmit={saveName} style={row}>
                <input aria-label={`New name for ${p.name}`} autoFocus value={renaming.name} maxLength={80} style={ss.input}
                  onChange={(e) => setRenaming({ id: p.id, name: e.target.value })} />
                <button type="submit" disabled={busy} style={btn}>Save</button>
                <button type="button" style={btn} onClick={() => setRenaming(null)}>Cancel</button>
              </form>
            ) : confirmRemove === p.id ? (
              <div style={row}>
                <span style={{ fontSize: '13px', color: colors.textPrimary }}>{`Remove ${p.name}? You won't be able to sign in with it any more.`}</span>
                <button type="button" disabled={busy} style={btn} onClick={() => void remove(p)}>Remove</button>
                <button type="button" autoFocus style={btn} onClick={() => setConfirmRemove(null)}>Cancel</button>
              </div>
            ) : (
              <div style={row}>
                <button type="button" aria-label={`Rename ${p.name}`} disabled={busy} style={btn} onClick={() => setRenaming({ id: p.id, name: p.name })}>Rename</button>
                <button type="button" aria-label={`Remove ${p.name}`} disabled={busy} style={btn} onClick={() => setConfirmRemove(p.id)}>Remove</button>
              </div>
            )}
          </SettingRow>
        ))}

        <div style={{ marginTop: spacing.md }}>
          {!adding ? (
            <button type="button" style={btn} onClick={() => { setAdding(true); setError(''); setNotice(''); }}>
              Add a passkey
            </button>
          ) : data.needs === 'password' ? (
            <form onSubmit={(e) => void add(e)} style={row}>
              <label htmlFor={`${fid}-pk-pw`} style={ss.label}>Your password</label>
              <input id={`${fid}-pk-pw`} type="password" autoComplete="current-password" value={password}
                onChange={(e) => setPassword(e.target.value)} style={ss.input} />
              <button type="submit" disabled={busy || !password} style={{ ...primary, opacity: busy || !password ? 0.6 : 1 }}>
                {busy ? "Adding…" : "Continue"}
              </button>
              <button type="button" disabled={busy} style={btn} onClick={() => { setAdding(false); setPassword(''); }}>Cancel</button>
            </form>
          ) : (
            <div>
              <p style={{ fontSize: '13px', color: colors.textSecondary, margin: `0 0 ${spacing.sm}` }}>
                You sign in with Google or SSO, so instead of a password this needs a sign-in in the last 10 minutes.
                If it says so, sign out and in again first.
              </p>
              <div style={row}>
                <button type="button" disabled={busy} style={primary} onClick={() => void add()}>
                  {busy ? "Adding…" : "Continue"}
                </button>
                <button type="button" disabled={busy} style={btn} onClick={() => setAdding(false)}>Cancel</button>
              </div>
            </div>
          )}
        </div>
      </div>
    </SettingsSection>
  );
}
