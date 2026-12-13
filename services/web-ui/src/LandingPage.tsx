import { useState, useEffect, useRef, type ReactNode } from 'react';
import { AlertTriangle, Barcode, Bell, Home, LayoutGrid, Lock, Eye, EyeOff, Settings, X, Mail, KeyRound } from 'lucide-react';
import { GoogleOAuthProvider, GoogleLogin } from '@react-oauth/google';
import { getColors, spacing, borderRadius, getBrandWash } from './colors';
import { useTheme } from './context/ThemeContext';
import { useToast } from './components/Toast';
import { setSessionToken } from './api';
import type { User } from './types';
import { autofillSupported, cancelled, failedBeforePrompt, passkeysOnServer, passkeysSupported, passkeysUnavailableReason, signInWithPasskey, stopPasskeyPrompt } from './utils/passkeys';

interface LandingPageProps {
  onLoginSuccess: (user: User) => void;
}

interface DemoAccount {
  username: string;
  password: string;
}

interface FeatureProps {
  icon: ReactNode;
  text: string;
}

function Feature({ icon, text }: FeatureProps) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: spacing.md, marginBottom: spacing.md, fontSize: '18px' }}>
      <span aria-hidden="true" style={{ display: 'flex' }}>{icon}</span>
      <span>{text}</span>
    </div>
  );
}

interface GoogleSignInBlockProps {
  googleClientId: string;
  onCredential: (credential: string) => void;
  onError: () => void;
}

function GoogleSignInBlock({ googleClientId, onCredential, onError }: GoogleSignInBlockProps) {
  const { isDark } = useTheme();
  const colors = getColors(isDark);
  if (!googleClientId) return null;
  return (
    <>
      <div style={{ display: 'flex', justifyContent: 'center', marginBottom: spacing.md }}>
        <GoogleOAuthProvider clientId={googleClientId}>
          <GoogleLogin
            onSuccess={(res) => { if (res.credential) onCredential(res.credential); else onError(); }}
            onError={onError}
            width="100%"
          />
        </GoogleOAuthProvider>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: spacing.md, marginBottom: spacing.md }}>
        <div style={{ flex: 1, height: '1px', background: colors.border }} />
        <span style={{ color: colors.textSecondary, fontSize: '14px' }}>or</span>
        <div style={{ flex: 1, height: '1px', background: colors.border }} />
      </div>
    </>
  );
}

interface GenericOidcConfig {
  enabled: boolean;
  provider_name: string;
  login_url: string;
}

function GenericOidcButton({ config }: { config: GenericOidcConfig | null }) {
  const { isDark } = useTheme();
  const colors = getColors(isDark);
  if (!config?.enabled) return null;
  return (
    <>
      <button
        onClick={() => { window.location.href = config.login_url; }}
        style={{ width: '100%', padding: spacing.lg, borderRadius: borderRadius.lg, border: `2px solid ${colors.border}`, background: colors.card, color: colors.textPrimary, fontSize: '18px', fontWeight: 'bold', cursor: 'pointer', marginBottom: spacing.md }}
      >
        Sign in with {config.provider_name}
      </button>
      <div style={{ display: 'flex', alignItems: 'center', gap: spacing.md, marginBottom: spacing.md }}>
        <div style={{ flex: 1, height: '1px', background: colors.border }} />
        <span style={{ color: colors.textSecondary, fontSize: '14px' }}>or</span>
        <div style={{ flex: 1, height: '1px', background: colors.border }} />
      </div>
    </>
  );
}

function LandingPage({ onLoginSuccess }: LandingPageProps) {
  const { isDark } = useTheme();
  const colors = getColors(isDark);
  const [view, setView] = useState<'landing' | 'login' | 'signup' | 'forgot'>('login');
  const [loading, setLoading] = useState(false);
  const [serverUrl, setServerUrl] = useState('');
  const [serverConfigured, setServerConfigured] = useState(true);
  const [showChangeServer, setShowChangeServer] = useState(false);
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [loginUsername, setLoginUsername] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [signupUsername, setSignupUsername] = useState('');
  const [signupEmail, setSignupEmail] = useState('');
  const [signupFullName, setSignupFullName] = useState('');
  const [signupPassword, setSignupPassword] = useState('');
  const [signupConfirmPassword, setSignupConfirmPassword] = useState('');
  const [forgotEmail, setForgotEmail] = useState('');
  const [resetSent, setResetSent] = useState(false);
  const [googleClientId, setGoogleClientId] = useState('');
  const [genericOidc, setGenericOidc] = useState<GenericOidcConfig | null>(null);
  const [demoMode, setDemoMode] = useState(false);
  const [demoAccounts, setDemoAccounts] = useState<DemoAccount[]>([]);
  const [demoSessionMinutes, setDemoSessionMinutes] = useState(10);
  const [loginError, setLoginError] = useState<string | null>(null);
  // The shared toast context (App's ToastProvider). The page used to render its own <Toast message=...>, which is the
  // provider, not a toast: no sign-in message ever showed.
  const toast = useToast();
  const showSuccess = (message: string) => { toast.success(message); };
  const showError = (message: string) => { toast.error(message); };

  useEffect(() => {
    const stored = localStorage.getItem('API_BASE_URL');
    if (stored) { setServerUrl(stored); setServerConfigured(true); }
    else {
      const checkSameOriginApi = async () => {
        try {
          const response = await fetch('/api/auth/status', { method: 'GET', headers: { 'Accept': 'application/json' } });
          if (response.ok) { localStorage.setItem('API_BASE_URL', window.location.origin); setServerUrl(window.location.origin); setServerConfigured(true); }
        } catch { /* API not at origin */ }
      };
      checkSameOriginApi();
    }
  }, []);

  useEffect(() => { if (serverConfigured) fetchOidcConfig(); }, [serverConfigured]);

  // Open registration, as the server says (ALLOW_REGISTRATION; off by default). Unknown until it answers: Sign up only
  // shows when the server takes new accounts, so nobody fills in a form it will refuse.
  const [allowRegistration, setAllowRegistration] = useState<boolean | null>(null);

  const fetchOidcConfig = async () => {
    try {
      const response = await fetch('/api/auth/status');
      if (response.ok) {
        const data = await response.json();
        if (data.oidc?.google_client_id) setGoogleClientId(data.oidc.google_client_id);
        if (data.oidc?.enabled) setGenericOidc({ enabled: true, provider_name: data.oidc.provider_name, login_url: data.oidc.login_url });
        setAllowRegistration(data.allow_registration === true);
        if (data.demo_mode) { setDemoMode(true); setDemoAccounts(data.demo_accounts || []); setDemoSessionMinutes(data.demo_session_minutes || 10); }
      }
    } catch { /* OIDC is optional */ }
  };

  // Google's Identity Services JS SDK hands us an ID token directly — same
  // verification contract the mobile app uses, no server-side redirect.
  const handleGoogleCredential = async (credential: string) => {
    setLoading(true);
    try {
      const response = await fetch('/api/auth/oidc', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider: 'google', id_token: credential }),
        credentials: 'include',
      });
      const data = await response.json();
      if (response.ok) {
        if (data.session_token) setSessionToken(data.session_token);
        showSuccess('Login successful!');
        onLoginSuccess(data.user);
      } else {
        showError(data.detail || 'Google sign-in failed.');
      }
    } catch { showError('Could not reach server - check your connection'); }
    finally { setLoading(false); }
  };

  const handleConfigureServer = () => {
    if (!serverUrl.trim()) { showError('Please enter a server URL'); return; }
    let cleanUrl = serverUrl.trim().replace(/\/+$/, '');
    cleanUrl = cleanUrl.replace(/^(https?:\/\/)+(https?:\/\/)+/gi, '$1');
    if (!cleanUrl.startsWith('http://') && !cleanUrl.startsWith('https://')) { showError('Invalid URL - must start with http:// or https://'); return; }
    localStorage.setItem('API_BASE_URL', cleanUrl);
    setServerConfigured(true);
    showSuccess('Server set. You can sign in now.');
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setLoginError(null);
    try {
      const response = await fetch('/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: loginUsername, password: loginPassword }), credentials: 'include' });
      if (response.ok) {
        const data = await response.json();
        if (data.session_token) setSessionToken(data.session_token);
        showSuccess('Login successful!');
        onLoginSuccess(data.user);
      } else {
        const error = await response.json();
        setLoginError(error.detail || 'Invalid username or password');
      }
    } catch { setLoginError('Could not reach server — check your connection'); }
    finally { setLoading(false); }
  };

  // Passkeys (catch-up Task 14): the same session and checks as a password sign-in.
  const [passkeyBusy, setPasskeyBusy] = useState(false);
  const busyRef = useRef(false);
  const [passkeyServer, setPasskeyServer] = useState<boolean | null>(null);
  // Bumped to start the browser's passkey autofill again: its challenge lasts two minutes, and a finished
  // attempt (from the button or the autofill list) leaves no prompt running.
  const [autofillRound, setAutofillRound] = useState(0);
  useEffect(() => { void passkeysOnServer().then(setPasskeyServer); }, []);
  const PASSKEY_FAILED = "That passkey didn't work. Try again, or use your password.";
  /** Resolves true when a passkey was picked and refused (worth offering the autofill again). */
  const handlePasskey = async (autofill = false): Promise<boolean> => {
    if (!autofill) { setPasskeyBusy(true); busyRef.current = true; }
    try {
      const response = await signInWithPasskey(autofill);
      const data = await response.json().catch(() => ({}));
      if (response.ok) {
        if (data.session_token) setSessionToken(data.session_token);
        showSuccess('Login successful!');
        onLoginSuccess(data.user);
        return false;
      }
      // The autofill path starts by itself on page load: when it fails before anyone picks a passkey, stay quiet.
      if (autofill && failedBeforePrompt(response)) return false;
      setLoginError(typeof data.detail === 'string' ? data.detail : PASSKEY_FAILED);
      return true;
    } catch (err) {
      if (!autofill && !cancelled(err)) setLoginError(PASSKEY_FAILED);
      return false;
    } finally {
      if (!autofill) { setPasskeyBusy(false); busyRef.current = false; }
    }
  };
  useEffect(() => {
    if (demoMode || !passkeyServer || view !== 'login' || !passkeysSupported()) return undefined;
    let live = true;
    // A fresh challenge before the current one expires (two minutes), unless a button attempt is running.
    const timer = setTimeout(() => { if (live && !busyRef.current) setAutofillRound((r) => r + 1); }, 100_000);
    void autofillSupported().then((ok) => {
      if (ok && live && !busyRef.current) void handlePasskey(true).then((again) => { if (again && live) setAutofillRound((r) => r + 1); });
    });
    return () => { live = false; clearTimeout(timer); stopPasskeyPrompt(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [demoMode, passkeyServer, view, autofillRound]);

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (signupPassword !== signupConfirmPassword) { showError('Passwords do not match'); return; }
    if (signupPassword.length < 8) { showError('Password must be at least 8 characters'); return; }
    setLoading(true);
    try {
      const response = await fetch('/api/auth/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: signupUsername, email: signupEmail, full_name: signupFullName, password: signupPassword }), credentials: 'include' });
      if (response.ok) {
        const data = await response.json();
        if (data.session_token) setSessionToken(data.session_token);
        showSuccess('Account created successfully!');
        onLoginSuccess(data.user);
      } else {
        const error = await response.json();
        showError(error.detail || 'Could not create account');
      }
    } catch { showError('Could not reach server - check your connection'); }
    finally { setLoading(false); }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const response = await fetch('/api/auth/forgot-password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: forgotEmail }) });
      if (response.ok) { setResetSent(true); showSuccess('Password reset email sent!'); }
      else { const error = await response.json(); showError(error.detail || 'Could not send reset email'); }
    } catch { showError('Could not reach server - check your connection'); }
    finally { setLoading(false); }
  };

  const outerStyle = { minHeight: '100vh', background: getBrandWash(isDark), display: 'flex', alignItems: 'center', justifyContent: 'center', padding: spacing.lg };
  const cardStyle = { background: colors.card, borderRadius: borderRadius.xl, padding: spacing.xl, boxShadow: '0 10px 34px rgba(60, 38, 12, 0.10)', border: `1px solid ${colors.border}`, maxWidth: '440px', width: '100%' };
  const primaryBtnStyle = { width: '100%', padding: spacing.lg, borderRadius: borderRadius.lg, border: 'none', background: colors.primary, color: colors.onPrimary, fontSize: '18px', fontWeight: 'bold' as const, cursor: loading ? 'not-allowed' : 'pointer' as const, opacity: loading ? 0.6 : 1 };
  const inputStyle = { width: '100%', padding: spacing.md, borderRadius: borderRadius.md, border: `2px solid ${colors.border}`, fontSize: '16px', backgroundColor: colors.background, color: colors.textPrimary };

  if (view === 'landing') {
    return (
      <div style={{ ...outerStyle, alignItems: 'flex-start', overflow: 'auto' }}>
        <div style={{ maxWidth: '1400px', width: '100%', display: 'flex', flexWrap: 'wrap', gap: spacing.xl, alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ color: colors.textPrimary, flex: '1 1 500px', minWidth: '320px', maxWidth: '600px' }}>
            <img src="/pantryPal.png" alt="pantryPal" style={{ width: '64px', height: '64px', marginBottom: spacing.md }} />
            <h1 style={{ fontSize: '48px', margin: 0, marginBottom: spacing.sm, fontWeight: 'bold' }}>pantryPal</h1>
            <p style={{ fontSize: '20px', opacity: 0.9, marginBottom: spacing.xl }}>Part of palStack - Self-hosted solutions for modern homes</p>
            <h2 style={{ fontSize: '32px', marginBottom: spacing.md }}>Never let food go to waste again</h2>
            <div style={{ marginBottom: spacing.xl }}>
              <Feature icon={<Barcode size={22} />} text="Add what you buy, one item or a whole list" />
              <Feature icon={<Bell size={22} />} text="Get notified about expiring items" />
              <Feature icon={<Home size={22} />} text="Integrate with Home Assistant" />
              <Feature icon={<LayoutGrid size={22} />} text="Track everything in one place" />
              <Feature icon={<Lock size={22} />} text="Your data stays on your server" />
            </div>
            <div style={{ background: 'rgba(255,255,255,0.1)', padding: spacing.lg, borderRadius: borderRadius.lg, borderLeft: '4px solid white' }}>
              <p style={{ margin: 0, marginBottom: spacing.sm, fontSize: '18px', fontWeight: 'bold' }}>palStack Mission</p>
              <p style={{ margin: 0, fontSize: '15px', lineHeight: 1.6, fontStyle: 'italic' }}>
                "That's what pals do – they show up and help with the everyday stuff. At palStack, we build simple, open-source tools that make life easier."
              </p>
            </div>
            <div style={{ marginTop: spacing.xl, display: 'flex', gap: spacing.lg, flexWrap: 'wrap' }}>
              <a href="https://github.com/palStack-io/pantrypal-core" target="_blank" rel="noopener noreferrer" style={{ color: colors.primaryDark, textDecoration: 'none', fontSize: '16px', fontWeight: 600 }}>Star on GitHub</a>
              <a href="https://pantrypal.palstack.io" target="_blank" rel="noopener noreferrer" style={{ color: colors.primaryDark, textDecoration: 'none', fontSize: '16px', fontWeight: 600 }}>Learn more</a>
            </div>
          </div>
          <div style={{ background: colors.card, borderRadius: borderRadius.xl, padding: spacing.xl, boxShadow: '0 20px 60px rgba(0,0,0,0.3)', flex: '0 1 450px', minWidth: '320px', maxWidth: '500px' }}>
            {!serverConfigured ? (
              <>
                <div style={{ textAlign: 'center', marginBottom: spacing.xl }}><h2 style={{ margin: 0, color: colors.textPrimary, fontSize: '28px' }}>Connect to pantryPal</h2><p style={{ color: colors.textSecondary, marginTop: spacing.sm }}>Enter your pantryPal server URL</p></div>
                <div style={{ marginBottom: spacing.lg }}>
                  <label style={{ display: 'block', marginBottom: spacing.sm, fontWeight: '600', color: colors.textPrimary }}>Server URL</label>
                  <input aria-label="Server URL" type="text" value={serverUrl} onChange={(e) => setServerUrl(e.target.value)} placeholder="http://192.168.1.100 or https://pantrypal.yourdomain.com" style={inputStyle} />
                </div>
                <button onClick={handleConfigureServer} style={{ ...primaryBtnStyle, opacity: 1 }}>Continue</button>
              </>
            ) : (
              <>
                <div style={{ textAlign: 'center', marginBottom: spacing.xl }}>
                  <h2 style={{ margin: 0, color: colors.textPrimary, fontSize: '28px' }}>Get Started</h2>
                  <p style={{ color: colors.textSecondary, marginTop: spacing.sm }}>Sign in to manage your pantry</p>
                  <button onClick={() => setServerConfigured(false)} style={{ background: 'none', border: 'none', color: colors.textSecondary, cursor: 'pointer', fontSize: '12px', marginTop: spacing.xs }}>Change server →</button>
                </div>
                <GoogleSignInBlock
                  googleClientId={googleClientId}
                  onCredential={handleGoogleCredential}
                  onError={() => showError('Google sign-in failed. Please try again.')}
                />
                <GenericOidcButton config={genericOidc} />
                <div style={{ display: 'flex', gap: spacing.md }}>
                  <button onClick={() => setView('login')} style={{ flex: 1, padding: spacing.lg, borderRadius: borderRadius.lg, border: 'none', background: colors.primary, color: colors.onPrimary, fontSize: '18px', fontWeight: 'bold', cursor: 'pointer' }}>Sign In</button>
                  {allowRegistration && <button onClick={() => setView('signup')} style={{ flex: 1, padding: spacing.lg, borderRadius: borderRadius.lg, border: `2px solid ${colors.primary}`, background: colors.card, color: colors.primary, fontSize: '18px', fontWeight: 'bold', cursor: 'pointer' }}>Sign Up</button>}
                </div>
                {allowRegistration === false && (
                  <p style={{ marginTop: spacing.md, textAlign: 'center', color: colors.textSecondary, fontSize: '14px' }}>
                    No account yet? Ask whoever runs this pantryPal to add you.
                  </p>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (view === 'login') {
    return (
      <div style={outerStyle}>
        <div style={cardStyle}>
          <div style={{ marginBottom: spacing.md }}>
            <button onClick={() => setShowChangeServer(!showChangeServer)} style={{ background: 'none', border: 'none', color: colors.textSecondary, cursor: 'pointer', fontSize: '13px', padding: 0 }}>
              {showChangeServer ? <><X size={14} aria-hidden="true" /> Cancel</> : <><Settings size={14} aria-hidden="true" /> Change server</>}
            </button>
            {showChangeServer && (
              <div style={{ marginTop: spacing.sm, display: 'flex', gap: spacing.sm }}>
                <input aria-label="Server URL" type="text" value={serverUrl} onChange={(e) => setServerUrl(e.target.value)} placeholder="http://192.168.1.100 or https://yourserver.com" style={{ flex: 1, padding: spacing.sm, borderRadius: borderRadius.md, border: `2px solid ${colors.border}`, fontSize: '13px', color: colors.textPrimary, background: colors.background }} />
                <button onClick={() => { handleConfigureServer(); setShowChangeServer(false); }} style={{ padding: `${spacing.sm} ${spacing.md}`, borderRadius: borderRadius.md, border: 'none', background: colors.primary, color: colors.onPrimary, fontWeight: 'bold', cursor: 'pointer', fontSize: '13px' }}>Save</button>
              </div>
            )}
          </div>
          <div style={{ textAlign: 'center', marginBottom: spacing.xl }}>
            <img src="/pantryPal.png" alt="pantryPal" style={{ width: '48px', height: '48px', marginBottom: spacing.sm }} />
            <h2 style={{ margin: 0, color: colors.textPrimary, fontSize: '28px' }}>Sign In to pantryPal</h2>
          </div>
          {demoMode && demoAccounts.length > 0 && (
            <div style={{ background: colors.accentBg, color: colors.textPrimary, border: `1px solid ${colors.border}`, padding: spacing.lg, borderRadius: borderRadius.lg, marginBottom: spacing.lg }}>
              <div style={{ fontWeight: 'bold', fontSize: '16px', marginBottom: spacing.sm }}>Try pantryPal with a Demo Account</div>
              <p style={{ fontSize: '14px', margin: 0, marginBottom: spacing.md, color: colors.textSecondary }}>Sessions auto-expire after {demoSessionMinutes} minutes.</p>
              <div style={{ background: colors.card, border: `1px solid ${colors.border}`, borderRadius: borderRadius.md, padding: spacing.md }}>
                {demoAccounts.map((account, index) => (
                  <div key={account.username} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: `${spacing.xs} 0`, borderBottom: index < demoAccounts.length - 1 ? `1px solid ${colors.border}` : 'none' }}>
                    <span style={{ fontFamily: 'monospace', fontSize: '14px' }}>{account.username}</span>
                    <span style={{ fontFamily: 'monospace', fontSize: '14px', color: colors.textSecondary }}>{account.password}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
          <GoogleSignInBlock
            googleClientId={googleClientId}
            onCredential={handleGoogleCredential}
            onError={() => showError('Google sign-in failed. Please try again.')}
          />
          <GenericOidcButton config={genericOidc} />
          <form onSubmit={handleLogin}>
            <div style={{ marginBottom: spacing.md }}>
              <label style={{ display: 'block', marginBottom: spacing.sm, fontWeight: '600', color: colors.textPrimary }}>Username or Email</label>
              <input aria-label="Username or Email" type="text" value={loginUsername} onChange={(e) => { setLoginUsername(e.target.value); setLoginError(null); }} required autoFocus autoComplete="username webauthn" style={inputStyle} />
            </div>
            <div style={{ marginBottom: spacing.md }}>
              <label style={{ display: 'block', marginBottom: spacing.sm, fontWeight: '600', color: colors.textPrimary }}>Password</label>
              <div style={{ position: 'relative' }}>
                <input aria-label="Password" type={showLoginPassword ? 'text' : 'password'} value={loginPassword} onChange={(e) => { setLoginPassword(e.target.value); setLoginError(null); }} autoComplete="current-password" required style={{ ...inputStyle, paddingRight: '48px', boxSizing: 'border-box' }} />
                <button type="button" aria-label={showLoginPassword ? 'Hide password' : 'Show password'} onClick={() => setShowLoginPassword(!showLoginPassword)} style={{ position: 'absolute', right: '12px', top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', fontSize: '18px', color: colors.textSecondary, padding: 0 }}>{showLoginPassword ? <EyeOff size={18} /> : <Eye size={18} />}</button>
              </div>
            </div>
            <button type="button" onClick={() => setView('forgot')} style={{ background: 'none', border: 'none', color: colors.primary, cursor: 'pointer', fontSize: '14px', marginBottom: spacing.lg }}>Forgot password?</button>
            {loginError && (
              <div role="alert" style={{ background: '#fef2f2', border: '1px solid #fca5a5', borderRadius: borderRadius.md, padding: `${spacing.sm} ${spacing.md}`, marginBottom: spacing.md, color: '#b91c1c', fontSize: '14px', display: 'flex', alignItems: 'center', gap: spacing.sm }}>
                <AlertTriangle size={16} aria-hidden="true" />
                {loginError}
              </div>
            )}
            <button type="submit" disabled={loading} style={primaryBtnStyle}>{loading ? 'Signing in…' : 'Sign In'}</button>
          </form>
          {!demoMode && passkeyServer && (passkeysSupported() ? (
            <button type="button" disabled={passkeyBusy}
              onClick={() => { stopPasskeyPrompt(); void handlePasskey(false).then(() => setAutofillRound((r) => r + 1)); }}
              style={{ ...primaryBtnStyle, marginTop: spacing.md, background: 'transparent', color: colors.textPrimary, border: `1px solid ${colors.border}`,
                cursor: passkeyBusy ? 'not-allowed' : 'pointer', opacity: passkeyBusy ? 0.6 : 1 }}>
              {passkeyBusy ? 'Signing in…' : 'Sign in with a passkey'}
            </button>
          ) : (
            <p style={{ marginTop: spacing.md, fontSize: '13px', color: colors.textSecondary, textAlign: 'center' }}>
              {passkeysUnavailableReason(true)}
            </p>
          ))}
          {allowRegistration === true && (
            <div style={{ marginTop: spacing.lg, textAlign: 'center', color: colors.textSecondary }}>
              Don't have an account?{' '}
              <button onClick={() => setView('signup')} style={{ background: 'none', border: 'none', color: colors.primary, cursor: 'pointer', fontSize: '16px', fontWeight: '600' }}>Sign up</button>
            </div>
          )}
          {allowRegistration === false && (
            <p style={{ marginTop: spacing.lg, textAlign: 'center', color: colors.textSecondary, fontSize: '14px' }}>
              No account yet? Ask whoever runs this pantryPal to add you.
            </p>
          )}
        </div>
      </div>
    );
  }

  if (view === 'signup') {
    return (
      <div style={outerStyle}>
        <div style={cardStyle}>
          <button onClick={() => setView('landing')} style={{ background: 'none', border: 'none', color: colors.textSecondary, cursor: 'pointer', marginBottom: spacing.md, fontSize: '16px' }}>← Back</button>
          <div style={{ textAlign: 'center', marginBottom: spacing.xl }}>
            <img src="/pantryPal.png" alt="pantryPal" style={{ width: '48px', height: '48px', marginBottom: spacing.sm }} />
            <h2 style={{ margin: 0, color: colors.textPrimary, fontSize: '28px' }}>Create Your Account</h2>
            <p style={{ color: colors.textSecondary, marginTop: spacing.sm }}>Join pantryPal and start tracking your inventory</p>
          </div>
          <form onSubmit={handleSignup}>
            {[
              { label: 'Username *', value: signupUsername, onChange: setSignupUsername, type: 'text', required: true, autoFocus: true },
              { label: 'Email *', value: signupEmail, onChange: setSignupEmail, type: 'email', required: true },
              { label: 'Full Name', value: signupFullName, onChange: setSignupFullName, type: 'text' },
              { label: 'Password *', value: signupPassword, onChange: setSignupPassword, type: 'password', required: true },
              { label: 'Confirm Password *', value: signupConfirmPassword, onChange: setSignupConfirmPassword, type: 'password', required: true },
            ].map(({ label, value, onChange, type, required, autoFocus }) => (
              <div key={label} style={{ marginBottom: spacing.md }}>
                <label style={{ display: 'block', marginBottom: spacing.sm, fontWeight: '600', color: colors.textPrimary }}>{label}</label>
                <input aria-label={label.replace(' *', '')} type={type} value={value} onChange={(e) => onChange(e.target.value)} required={required} autoFocus={autoFocus} style={inputStyle} />
              </div>
            ))}
            <button type="submit" disabled={loading} style={{ ...primaryBtnStyle, marginTop: spacing.sm }}>{loading ? 'Creating account…' : 'Create Account'}</button>
          </form>
          <div style={{ marginTop: spacing.lg, textAlign: 'center', color: colors.textSecondary }}>
            Already have an account?{' '}
            <button onClick={() => setView('login')} style={{ background: 'none', border: 'none', color: colors.primary, cursor: 'pointer', fontSize: '16px', fontWeight: '600' }}>Sign in</button>
          </div>
        </div>
      </div>
    );
  }

  if (view === 'forgot') {
    if (resetSent) {
      return (
        <div style={outerStyle}>
          <div style={{ ...cardStyle, textAlign: 'center' }}>
            <div aria-hidden="true" style={{ display: 'flex', justifyContent: 'center', marginBottom: spacing.md, color: colors.primary }}><Mail size={48} /></div>
            <h2 style={{ color: colors.textPrimary, marginBottom: spacing.md }}>Check Your Email</h2>
            <p style={{ color: colors.textSecondary, lineHeight: 1.6, marginBottom: spacing.xl }}>If an account exists with that email, we've sent password reset instructions.</p>
            <button onClick={() => { setView('login'); setResetSent(false); setForgotEmail(''); }} style={{ ...primaryBtnStyle, opacity: 1 }}>Back to Sign In</button>
          </div>
        </div>
      );
    }
    return (
      <div style={outerStyle}>
        <div style={cardStyle}>
          <button onClick={() => setView('login')} style={{ background: 'none', border: 'none', color: colors.textSecondary, cursor: 'pointer', marginBottom: spacing.md, fontSize: '16px' }}>← Back</button>
          <div style={{ textAlign: 'center', marginBottom: spacing.xl }}>
            <div aria-hidden="true" style={{ display: 'flex', justifyContent: 'center', marginBottom: spacing.sm, color: colors.primary }}><KeyRound size={40} /></div>
            <h2 style={{ margin: 0, color: colors.textPrimary, fontSize: '28px' }}>Reset Password</h2>
            <p style={{ color: colors.textSecondary, marginTop: spacing.sm }}>Enter your email to receive reset instructions</p>
          </div>
          <form onSubmit={handleForgotPassword}>
            <div style={{ marginBottom: spacing.lg }}>
              <label style={{ display: 'block', marginBottom: spacing.sm, fontWeight: '600', color: colors.textPrimary }}>Email Address</label>
              <input aria-label="Email Address" type="email" value={forgotEmail} onChange={(e) => setForgotEmail(e.target.value)} required autoFocus placeholder="your.email@example.com" style={inputStyle} />
            </div>
            <button type="submit" disabled={loading} style={primaryBtnStyle}>{loading ? 'Sending…' : 'Send Reset Link'}</button>
          </form>
        </div>
      </div>
    );
  }

  return null;
}

export default LandingPage;
