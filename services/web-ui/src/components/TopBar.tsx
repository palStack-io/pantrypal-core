import { useState, useRef, useEffect } from 'react';
import { Bell, AlertTriangle, Calendar, Menu } from 'lucide-react';
import { getColors, getFreshness, spacing, borderRadius } from '../colors';
import { getItems, getItemStats } from '../api';
import type { Item } from '../types';
import { getExpiryStatus, getExpiryBadgeText, getExpiryStatusLabel, getFreshnessState } from '../utils/dateUtils';
import { useTheme } from '../context/ThemeContext';
import { ITEMS_CHANGED_EVENT } from '../api';
import type { User as UserType } from '../types';
import { useMediaQuery } from '../hooks/useMediaQuery';

interface TopBarProps {
  currentUser?: UserType | null;
  onToggleSidebar?: () => void;
  /** Whether the drawer is open, so the menu button can say so. */
  sidebarOpen?: boolean;
  onSelectExpiry?: (filter: 'expiring' | 'expired') => void;
}

export function TopBar({ currentUser, onToggleSidebar, onSelectExpiry, sidebarOpen = false }: TopBarProps) {
  const { isDark, highContrast } = useTheme();
  const colors = getColors(isDark, highContrast);
  const [showNotifications, setShowNotifications] = useState(false);
  // Wide screens show the household in the side nav (redesign 2026-12-03); the rail and the drawer have no room.
  const pantryInNav = useMediaQuery('(min-width: 1025px)');
  const notificationRef = useRef<HTMLDivElement>(null);

  // *** THE DOT IS A COUNT, THE LIST IS FETCHED ON OPEN. ***
  // This used to hold a third `useItems()` -- a full 50-item page pulled on
  // every navigation purely to decide whether to show a 7px dot, and then to
  // list "expiring" items that were only the expiring ones on page one.
  // /api/items/stats is one row of counts, and the list is only worth fetching
  // when someone actually opens the panel.
  const [alertCount, setAlertCount] = useState(0);
  const [expiringItems, setExpiringItems] = useState<Item[]>([]);
  const [loadingAlerts, setLoadingAlerts] = useState(false);

  useEffect(() => {
    const refresh = () => {
      getItemStats()
        .then(s => setAlertCount((s.expiring_soon || 0) + (s.expired || 0)))
        .catch(() => {});
    };
    refresh();
    window.addEventListener(ITEMS_CHANGED_EVENT, refresh);
    return () => window.removeEventListener(ITEMS_CHANGED_EVENT, refresh);
  }, []);

  const openNotifications = async () => {
    const next = !showNotifications;
    setShowNotifications(next);
    if (!next) return;
    setLoadingAlerts(true);
    try {
      // Two buckets, pantry-wide, newest concern first. Expired before expiring
      // because an expired item is the one you can still act on today.
      const [expired, soon] = await Promise.all([
        getItems({ expiry: 'expired', sort: 'expiry' }, null, 5, 0),
        getItems({ expiry: 'expiring', sort: 'expiry' }, null, 10, 0),
      ]);
      const unwrap = (d: unknown): Item[] =>
        Array.isArray(d) ? (d as Item[]) : ((d as { items?: Item[] })?.items ?? []);
      setExpiringItems([...unwrap(expired), ...unwrap(soon)].slice(0, 10));
    } catch {
      setExpiringItems([]);
    } finally {
      setLoadingAlerts(false);
    }
  };

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (notificationRef.current && !notificationRef.current.contains(event.target as Node)) setShowNotifications(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const btnStyle = { width: '44px', height: '44px', borderRadius: '50%', border: `1px solid ${colors.border}`, background: colors.card, boxShadow: '0 2px 8px rgba(0,0,0,0.12)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: colors.textSecondary, transition: 'box-shadow 0.15s var(--ease-out), transform 0.15s var(--ease-out)', flexShrink: 0 };
  const hoverIn = (e: React.MouseEvent<HTMLButtonElement>) => { e.currentTarget.style.boxShadow = '0 4px 14px rgba(0,0,0,0.18)'; e.currentTarget.style.transform = 'translateY(-1px)'; };
  const hoverOut = (e: React.MouseEvent<HTMLButtonElement>) => { e.currentTarget.style.boxShadow = '0 2px 8px rgba(0,0,0,0.12)'; e.currentTarget.style.transform = 'none'; };

  return (
    <header style={{ position: 'fixed', top: spacing.lg, right: spacing.lg, display: 'flex', gap: spacing.sm, alignItems: 'center', zIndex: 200 }}>
      <button
        id="tour-mobile-menu"
        className="mobile-menu-btn"
        onClick={onToggleSidebar}
        style={btnStyle}
        title="Menu"
        aria-label={sidebarOpen ? "Close navigation menu" : "Open navigation menu"}
        aria-expanded={sidebarOpen}
        aria-controls="app-sidebar"
        onMouseEnter={hoverIn}
        onMouseLeave={hoverOut}
      >
        <Menu size={18} />
      </button>
      <div ref={notificationRef} style={{ position: 'relative' }}>
        <button
          onClick={openNotifications}
          style={{ ...btnStyle, color: alertCount > 0 ? colors.warning : colors.textSecondary }}
          title="Notifications"
          aria-label={alertCount > 0 ? (alertCount === 1 ? `Notifications, ${alertCount} item needs attention` : `Notifications, ${alertCount} items need attention`) : "Notifications"}
          aria-expanded={showNotifications}
          onMouseEnter={hoverIn}
          onMouseLeave={hoverOut}
        >
          <Bell size={16} />
          {alertCount > 0 && <span style={{ position: 'absolute', top: '5px', right: '5px', width: '7px', height: '7px', borderRadius: '50%', backgroundColor: colors.danger, border: `1.5px solid ${colors.card}` }} />}
        </button>
        {showNotifications && (
          <div style={{ position: 'fixed', top: `calc(${spacing.lg} + 52px)`, right: spacing.lg, width: 'min(380px, calc(100vw - 32px))', background: colors.card, border: `1px solid ${colors.border}`, borderRadius: borderRadius.lg, boxShadow: '0 8px 24px rgba(0,0,0,0.15)', maxHeight: 'min(480px, 70vh)', overflowY: 'auto', zIndex: 300 }}>
            <div style={{ padding: `${spacing.md} ${spacing.lg}`, borderBottom: `1px solid ${colors.border}`, fontWeight: '600', color: colors.textPrimary, display: 'flex', alignItems: 'center', gap: spacing.sm, fontSize: '14px' }}>
              <AlertTriangle size={16} /><span>{(alertCount === 1 ? `Notifications (${alertCount})` : `Notifications (${alertCount})`)}</span>
            </div>
            {loadingAlerts ? (
              <div style={{ padding: `${spacing.xl} ${spacing.lg}`, textAlign: 'center', color: colors.textSecondary, fontSize: '14px' }}>Loading…</div>
            ) : expiringItems.length === 0 ? (
              <div style={{ padding: `${spacing.xl} ${spacing.lg}`, textAlign: 'center', color: colors.textSecondary, fontSize: '14px' }}>Nothing to use up yet</div>
            ) : (
              expiringItems.map(item => {
                const status = getExpiryStatus(item.expiry_date);
                const badge = getExpiryBadgeText(item.expiry_date);
                const tone = getFreshness(isDark)[getFreshnessState(item.expiry_date)];
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => { onSelectExpiry?.(status === 'expired' ? 'expired' : 'expiring'); setShowNotifications(false); }}
                    style={{ display: 'block', width: '100%', textAlign: 'left', background: 'transparent', border: 'none', borderBottom: `1px solid ${colors.border}`, fontFamily: 'inherit', padding: `${spacing.md} ${spacing.lg}`, transition: 'background 0.15s var(--ease-out)', cursor: onSelectExpiry ? 'pointer' : 'default' }}
                    onMouseEnter={e => e.currentTarget.style.background = colors.background}
                    onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'start', gap: spacing.sm }}>
                      <div style={{ flex: 1 }}>
                        <div style={{ fontWeight: '500', color: colors.textPrimary, marginBottom: spacing.xs, fontSize: '14px' }} translate="no">{item.name}</div>
                        <div style={{ fontSize: '12px', color: colors.textSecondary, display: 'flex', alignItems: 'center', gap: spacing.xs }}>
                          <Calendar size={11} />{badge}
                        </div>
                      </div>
                      <span style={{ padding: `${spacing.xs} ${spacing.sm}`, backgroundColor: tone.bg, color: tone.fg, borderRadius: borderRadius.sm, fontSize: '12px', fontWeight: '600', whiteSpace: 'nowrap' }}>{getExpiryStatusLabel(status)}</span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        )}
      </div>

    </header>
  );
}

export default TopBar;
