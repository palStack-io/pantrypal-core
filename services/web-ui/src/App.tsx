import { useState, useEffect, type ReactNode } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, useNavigate, useLocation } from 'react-router-dom';
import Sidebar from './components/Sidebar';
import TopBar from './components/TopBar';
import InventoryPage from './pages/InventoryPage';
import { ShoppingListPage } from './pages/ShoppingListPage';
import { InsightsPage } from './pages/InsightsPage';
import { RecipesPage } from './pages/RecipesPage';
import { MealPlanPage } from './pages/MealPlanPage';
import SettingsPage from './SettingsPage';
import LandingPage from './LandingPage';
import VerifyEmailPage from './VerifyEmailPage';
import ResetPasswordPage from './ResetPasswordPage';
import { getItems, getCurrentUser, isServerConfigured, logout } from './api';
import { setSessionExpiredHandler } from './authEvents';
import { rememberIntendedPath, takeIntendedPath } from './utils/intendedPath';
import { NotFoundPage } from './pages/NotFoundPage';
import { CheckinPage } from './pages/CheckinPage';
import { MakeFoodLastPage } from './pages/MakeFoodLastPage';
import { RouteFade } from './motion/RouteFade';
import PalstackFooter from './components/PalstackFooter';
import { ThemeProvider, useTheme } from './context/ThemeContext';
import { ToastProvider } from './components/Toast';
import { DialogProvider } from './components/DialogProvider';
import { ErrorBoundary } from './components/ErrorBoundary';
import TourOverlay from './components/onboarding/TourOverlay';
import { useTour } from './components/onboarding/useTour';
import type { User } from './types';
import { PreferencesProvider } from './preferences/PreferencesContext';
import { MotionKitProvider } from './vendor/palstack-motion-kit';
import { useReducedMotion } from './motion/useReducedMotion';
import { X } from 'lucide-react';
import './App.css';
import { clearAllQueues } from './hooks/shopSync';

/**
 * Paths the app serves, kept beside the <Routes> block below. A signed-out visitor on any other path sees Not Found;
 * one on these sees sign-in and lands back here after.
 */
const KNOWN_ROUTES = ['/', '/inventory', '/add', '/check-in', '/make-food-last', '/shopping', '/insights', '/recipes', '/meal-plan', '/settings', '/verify-email', '/reset-password'];

function isKnownRoute(pathname: string): boolean {
  // A recipe has its own address: /recipes/<id> (one segment; RecipeNotFound answers an unknown id).
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;   // /recipes/ is /recipes
  return KNOWN_ROUTES.includes(path) || /^\/recipes\/[^/]+$/.test(path);
}

function AppContent() {
  const [showLanding, setShowLanding] = useState(false);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [splashVisible, setSplashVisible] = useState(false);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [filters, setFilters] = useState<Record<string, string | null>>({});
  const [userInfoError, setUserInfoError] = useState(false);
  const { isDark, toggle: toggleDark } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();
  const isAuthenticated = !checkingAuth && !showLanding;
  const { active: tourActive, step: tourStep, total: tourTotal, next: tourNext, prev: tourPrev, goTo: tourGoTo, end: tourEnd, replay: tourReplay } = useTour(isAuthenticated);

  const isSpecialRoute = location.pathname === '/verify-email' || location.pathname === '/reset-password';
  const urlParams = new URLSearchParams(location.search);
  const token = urlParams.get('token');

  useEffect(() => { checkAuth(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // A session that dies mid-use (expired or revoked) puts the app back on sign-in instead of
  // leaving it on screens where every request fails.
  useEffect(() => {
    setSessionExpiredHandler(() => {
      setCurrentUser(null);
      setShowLanding(true);
      navigate('/');
    });
    return () => setSessionExpiredHandler(null);
  }, [navigate]);

  // Only show the boot splash if the auth check takes a moment.
  useEffect(() => {
    if (!checkingAuth) { setSplashVisible(false); return; }
    const timer = setTimeout(() => setSplashVisible(true), 200);
    return () => clearTimeout(timer);
  }, [checkingAuth]);

  const checkAuth = async () => {
    if (!isServerConfigured()) {
      setShowLanding(true);
      setCheckingAuth(false);
      return;
    }

    try {
      await getItems();
      try {
        const user = await getCurrentUser();
        setCurrentUser(user);
      } catch (userError) {
        console.warn('Could not fetch user info:', userError);
        setUserInfoError(true);
      }
      setShowLanding(false);
    } catch (error) {
      const isAuthError = (error as any)?.response?.status === 401;
      const isNetworkError = !(error as any)?.response;
      setShowLanding(isAuthError || isNetworkError);
    } finally {
      setCheckingAuth(false);
    }
  };

  const handleFilterChange = (newFilters: Record<string, string | null>) => {
    setFilters(newFilters);
  };

  // The one signed-in exit: the server session ends first, then this browser forgets it.
  const handleLogout = async () => {
    try { await logout(); } catch { /* clear the client either way */ }
    clearAllQueues(); // shopping changes waiting for a signal belong to whoever was signed in
    setCurrentUser(null);
    setShowLanding(true);
    navigate('/');
  };

  if (isSpecialRoute) {
    if (location.pathname === '/verify-email') {
      return <VerifyEmailPage token={token} onSuccess={() => { setShowLanding(true); navigate('/'); }} />;
    }
    if (location.pathname === '/reset-password') {
      return <ResetPasswordPage token={token} onSuccess={() => { setShowLanding(true); navigate('/'); }} />;
    }
  }

  if (checkingAuth) {
    if (!splashVisible) return null;
    return (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100vh', background: isDark ? '#0c0a09' : '#fafaf9' }}>
        <div style={{ textAlign: 'center' }}>
          <img src="/pantryPal.png" alt="pantryPal" style={{ width: '48px', height: '48px', marginBottom: '16px' }} />
          <div style={{ fontSize: '18px', color: isDark ? '#d6d3d1' : '#6b6460' }}>Loading pantryPal...</div>
        </div>
      </div>
    );
  }

  if (showLanding) {
    // A signed-out visitor on a path the app does not serve sees Not Found, not the sign-in page.
    if (!isKnownRoute(location.pathname)) {
      return <NotFoundPage signedOut />;
    }
    // Remember where they were going, so signing in takes them there.
    rememberIntendedPath(location.pathname + location.search);
    return <Routes><Route path="*" element={<LandingPage onLoginSuccess={(user) => {
      setCurrentUser(user);
      setShowLanding(false);
      navigate(takeIntendedPath() ?? '/');
    }} />} /></Routes>;
  }

  return (
    <div className="app">
      {/* First in the DOM: tab order follows DOM order. Off-screen until focused. */}
      <a href="#main-content" className="skip-link">Skip to content</a>
      {tourActive && (
        <TourOverlay
          step={tourStep}
          total={tourTotal}
          onNext={tourNext}
          onPrev={tourPrev}
          onGoTo={tourGoTo}
          onEnd={tourEnd}
        />
      )}
      {sidebarOpen && <div className="sidebar-backdrop" onClick={() => setSidebarOpen(false)} />}
      <Sidebar
        isOpen={sidebarOpen}
        currentPath={location.pathname}
        onNavigate={(path) => { navigate(path); setSidebarOpen(false); }}
        onFilterChange={handleFilterChange}
        currentFilters={filters}
        currentUser={currentUser}
        onSettingsClick={() => { navigate('/settings'); setSidebarOpen(false); }}
        onToggleDark={toggleDark}
        onLogout={handleLogout}
      />
      <TopBar
        currentUser={currentUser}
        onToggleSidebar={() => setSidebarOpen(o => !o)}
        sidebarOpen={sidebarOpen}
        onSelectExpiry={(filter) => { navigate('/inventory'); handleFilterChange({ filter, location: null, category: null }); setSidebarOpen(false); }}
      />
      <div className="main-content-wrapper" style={{ position: 'relative' }}>
        {userInfoError && (
          <div role="status" style={{ background: 'var(--bg-accent)', color: 'var(--text-primary)', border: '1px solid var(--border)', padding: '12px 16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '14px', fontWeight: 500 }}>
            <span>We couldn't load your account details. Some things may not show until you refresh.</span>
            <button onClick={() => setUserInfoError(false)} aria-label="Dismiss" style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '4px 8px', color: 'var(--text-primary)', fontSize: '18px', lineHeight: 1 }}>
              <X size={18} aria-hidden="true" />
            </button>
          </div>
        )}
        {/* tabIndex 0: this is the scroll container, and the skip link's target. */}
        <main className="main-content" id="main-content" tabIndex={0}>
          <RouteFade>
          <Routes>
            <Route path="/" element={<InventoryPage sidebarFilters={filters} />} />
            <Route path="/inventory" element={<InventoryPage sidebarFilters={filters} />} />
            <Route path="/add" element={<Navigate to="/inventory?add=1" replace />} />
            <Route path="/check-in" element={<CheckinPage />} />
            <Route path="/make-food-last" element={<MakeFoodLastPage />} />
            <Route path="/shopping" element={<ShoppingListPage />} />
            <Route path="/insights" element={<InsightsPage onShowExpiring={() => { navigate('/inventory'); handleFilterChange({ filter: 'expiring', location: null, category: null }); }} />} />
            <Route path="/recipes" element={<RecipesPage currentUser={currentUser} />} />
            <Route path="/recipes/:recipeId" element={<RecipesPage currentUser={currentUser} />} />
            <Route path="/meal-plan" element={<MealPlanPage />} />
            {/* Settings opens inside the shell (it used to replace the whole app). */}
            <Route path="/settings" element={<SettingsPage currentUser={currentUser} onReplayTour={() => { tourReplay(); navigate('/'); }} initialTab={urlParams.get('tab') || undefined} onLogout={handleLogout} />} />
            <Route path="*" element={<NotFoundPage />} />
          </Routes>
          </RouteFade>
          <PalstackFooter />
        </main>
      </div>
    </div>
  );
}

/** The shared motion kit, fed the app's own Reduce motion answer. */
function PalMotion({ children }: { children: ReactNode }) {
  const { isDark } = useTheme();
  useEffect(() => { document.documentElement.style.setProperty('--mk-shadow-rgb', isDark ? '0, 0, 0' : '60, 40, 20'); }, [isDark]);
  return <MotionKitProvider reduced={useReducedMotion()}>{children}</MotionKitProvider>;
}

function App() {
  return (
    <ErrorBoundary>
      <PreferencesProvider>
      <ThemeProvider>
      <PalMotion>
        <Router>
          <ToastProvider>
            <DialogProvider>
              <AppContent />
            </DialogProvider>
          </ToastProvider>
        </Router>
      </PalMotion>
      </ThemeProvider>
      </PreferencesProvider>
    </ErrorBoundary>
  );
}

export default App;
