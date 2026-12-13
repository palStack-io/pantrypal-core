import { useState, useEffect, ReactNode } from 'react';
import { Package, AlertTriangle, XCircle, ShoppingCart, TrendingUp, ChefHat, CalendarDays, Leaf, ChevronDown, ChevronRight, MapPin, Tag, Settings, Moon, Sun, LogOut } from 'lucide-react';
import { getColors, borderRadius } from '../colors';
import { getEmojiForLocation, getEmojiForCategory } from '../defaults';
import { useLocations } from '../hooks/useLocations';
import { useTheme } from '../context/ThemeContext';
import { getItemStats, ITEMS_CHANGED_EVENT } from '../api';
import type { ItemStats } from '../types';
import type { User } from '../types';
import Glyph from './ui/Glyph';
import * as format from '../utils/format';
import './sidebar.css';

/**
 * Primary navigation.
 *
 * *** TWO THINGS HERE WERE REWRITTEN AFTER THE 2026-09-20 UI AUDIT. ***
 *
 * 1. EVERY COUNT COMES FROM /api/items/stats, NOT FROM A PAGE OF ITEMS.
 *    This used to hold its own `useItems()` and derive the location and
 *    category rows from whatever 50 items came back. On a 96-item pantry the
 *    rows summed to 50 directly beneath a header reading 96, and two locations
 *    holding 31 items between them did not appear at all — while Settings told
 *    the owner those locations were "empty". The endpoint now returns facets
 *    for the whole pantry; nothing here does arithmetic on a page.
 *    Dropping the hook also removed one of the five /api/items requests a
 *    single page load was firing.
 *
 * 2. THE ROWS ARE CONTROLS, NOT DIVS.
 *    They were `<div onClick>` with no role and no tabindex: 22 things that
 *    rendered a pointer cursor and none of them reachable by Tab, so the whole
 *    primary navigation was unusable by keyboard and invisible to a screen
 *    reader. Route rows are now `<a href>` — real links, so middle-click and
 *    open-in-new-tab work — and filter rows are `<button>`, because a filter
 *    that is not in the URL is not a location and a link would be a lie.
 */

interface SidebarProps {
  isOpen: boolean;
  currentPath: string;
  onNavigate: (path: string) => void;
  onFilterChange: (filters: Record<string, string | null>) => void;
  currentFilters?: Record<string, string | null>;
  currentUser?: User | null;
  onSettingsClick: () => void;
  onToggleDark: () => void;
  onLogout: () => void;
}

interface NavGroupProps {
  title: string;
  count: number;
  /** Shown only on the tablet icon rail, where the title is hidden. */
  icon: ReactNode;
  children: ReactNode;
  colors: ReturnType<typeof getColors>;
  defaultOpen?: boolean;
}

interface NavRowProps {
  id?: string;
  icon: ReactNode;
  label: string;
  count?: number;
  active: boolean;
  onClick: () => void;
  colors: ReturnType<typeof getColors>;
  /** Present for a real destination; absent for a filter, which has no URL. */
  href?: string;
  /** The label is the user's own data (a location/category name): never translate it. */
  userContent?: boolean;
}

const EMPTY_STATS: ItemStats = {
  total: 0, expiring_soon: 0, expired: 0, fresh: 0, no_date: 0,
  total_quantity: 0, manually_added: 0, locations: [], categories: [],
};

export function Sidebar({ isOpen, currentPath, onNavigate, onFilterChange, currentFilters = {}, currentUser, onSettingsClick, onToggleDark, onLogout }: SidebarProps) {
  const { isDark, highContrast } = useTheme();
  const colors = getColors(isDark, highContrast);
  const [stats, setStats] = useState<ItemStats>(EMPTY_STATS);
  // *** THE EMOJI HAS TO COME FROM THE SAME PLACE SETTINGS READS IT. ***
  // getEmojiForLocation looks a name up in a hardcoded default table, but the
  // user edits the emoji in Settings -> Locations & Categories, which writes
  // the DB. The two disagreed in the same session: Basement Pantry rendered
  // 🏚️ here and 📦 there; Counter 📍 and 🍽; Pantry 🏠 and 🏪. The DB wins;
  // the default table is the fallback for a name it has never seen.
  const { locationEmoji, categoryEmoji } = useLocations();

  // One request, pantry-wide, refreshed whenever anything writes an item.
  useEffect(() => {
    const refreshStats = () => {
      getItemStats().then(s => setStats({ ...EMPTY_STATS, ...s })).catch(() => {});
    };
    refreshStats();
    window.addEventListener(ITEMS_CHANGED_EVENT, refreshStats);
    return () => window.removeEventListener(ITEMS_CHANGED_EVENT, refreshStats);
  }, []);

  const go = (path: string, filters: Record<string, string | null>) => {
    onNavigate(path);
    onFilterChange(filters);
  };
  const noFilters = { filter: null, location: null, category: null };
  const onPath = (path: string) => currentPath === path || currentPath.startsWith(`${path}/`);
  const attention = stats.expiring_soon > 0 || stats.expired > 0;

  return (
    <nav
      id="app-sidebar"
      className={`sidebar${isOpen ? ' open' : ''}`}
      style={{ background: colors.card }}
      aria-label="Main"
    >
      {/* Side nav redesign 2026-12-03 (the pick, option B "attention card"): the logo with the household under it,
          a card for what to use first, plain links, Locations and Categories folded under Browse, and a calmer footer. */}
      <div style={{ padding: '20px 16px 12px', display: 'flex', alignItems: 'center', gap: '10px' }}>
        <img src="/pantryPal.png" alt="" style={{ width: '28px', height: '28px', flexShrink: 0 }} />
        <div className="sidebar-label" style={{ display: 'flex', flexDirection: 'column', minWidth: 0, flex: 1 }}>
          <span style={{ fontSize: '18px', fontWeight: 700, color: colors.textPrimary }}>pantryPal</span>
        </div>
      </div>

      <div style={{ flex: 1, padding: '4px 12px 12px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '16px' }}>
        {attention && (
          <div className="sidebar-attention" style={{ background: colors.background, border: `1px solid ${colors.border}`, borderRadius: borderRadius.lg, padding: '4px' }}>
            <div className="sidebar-label" style={{ fontSize: '13px', color: colors.textSecondary, padding: '8px 10px 4px' }}>Use these first</div>
            {stats.expiring_soon > 0 && (
              <AttentionRow icon={<AlertTriangle size={18} />} count={stats.expiring_soon} tone={colors.warningText} label="Expiring soon"
                active={currentFilters.filter === 'expiring'} onClick={() => go('/inventory', { ...noFilters, filter: 'expiring' })} colors={colors} />
            )}
            {stats.expired > 0 && (
              <AttentionRow icon={<XCircle size={18} />} count={stats.expired} tone={colors.expiredText} label="Expired"
                active={currentFilters.filter === 'expired'} onClick={() => go('/inventory', { ...noFilters, filter: 'expired' })} colors={colors} />
            )}
          </div>
        )}

        <div>
          <NavRow id="tour-nav-inventory" href="/inventory" icon={<Package size={18} />} label="All items" count={stats.total}
            active={currentPath === '/inventory' && !currentFilters.filter && !currentFilters.location && !currentFilters.category}
            onClick={() => go('/inventory', noFilters)} colors={colors} />
          <NavRow id="tour-nav-recipes" href="/recipes" icon={<ChefHat size={18} />} label="Recipes"
            active={onPath('/recipes')} onClick={() => go('/recipes', noFilters)} colors={colors} />
          <NavRow id="tour-nav-mealplan" href="/meal-plan" icon={<CalendarDays size={18} />} label="Meal plan"
            active={onPath('/meal-plan')} onClick={() => go('/meal-plan', noFilters)} colors={colors} />
          <NavRow id="tour-nav-shopping" href="/shopping" icon={<ShoppingCart size={18} />} label="Shopping list"
            active={onPath('/shopping')} onClick={() => go('/shopping', noFilters)} colors={colors} />
          <NavRow id="tour-nav-insights" href="/insights" icon={<TrendingUp size={18} />} label="Insights"
            active={onPath('/insights')} onClick={() => go('/insights', noFilters)} colors={colors} />
          <NavRow id="nav-make-food-last" href="/make-food-last" icon={<Leaf size={18} />} label="Make food last"
            active={onPath('/make-food-last')} onClick={() => go('/make-food-last', noFilters)} colors={colors} />
        </div>

        {(stats.locations.length > 0 || stats.categories.length > 0) && (
          <div>
            <div className="sidebar-label" style={{ fontSize: '13px', color: colors.textSecondary, padding: '0 12px 4px' }}>Browse</div>
            {stats.locations.length > 0 && (
              <NavGroup title="Locations" icon={<MapPin size={18} />} count={stats.locations.length} colors={colors} defaultOpen={!!currentFilters.location}>
                {stats.locations.map(({ name, count }) => (
                  <NavRow key={name} icon={locationEmoji[name] ?? getEmojiForLocation(name)} label={name} userContent count={count}
                    active={currentFilters.location === name} onClick={() => go('/inventory', { ...noFilters, location: name })} colors={colors} />
                ))}
              </NavGroup>
            )}
            {stats.categories.length > 0 && (
              <NavGroup title="Categories" icon={<Tag size={18} />} count={stats.categories.length} colors={colors} defaultOpen={!!currentFilters.category}>
                {stats.categories.map(({ name, count }) => (
                  <NavRow key={name} icon={categoryEmoji[name] ?? getEmojiForCategory(name)} label={name} userContent count={count}
                    active={currentFilters.category === name} onClick={() => go('/inventory', { ...noFilters, category: name })} colors={colors} />
                ))}
              </NavGroup>
            )}
          </div>
        )}
      </div>

      {currentUser && (
        <div style={{ padding: '12px', borderTop: `1px solid ${colors.border}`, flexShrink: 0, display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {/* Two rows, not one. With three 44px controls beside it the name had
              about 80px and rendered as "Priya…". The identity gets the full
              width; the controls get their own line and keep their hit areas. */}
          <button
            type="button"
            onClick={onSettingsClick}
            style={{ display: 'flex', alignItems: 'center', gap: '10px', width: '100%', background: 'none', border: 'none', cursor: 'pointer', padding: '4px', minWidth: 0, fontFamily: 'inherit' }}
          >
            <div style={{
              width: '36px', height: '36px', borderRadius: '50%', flexShrink: 0,
              background: colors.accentBg, color: colors.primaryDark,
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontWeight: 700, fontSize: '14px',
            }}>
              {((currentUser.full_name || currentUser.username || '?')[0]).toUpperCase()}
            </div>
            <div className="sidebar-user-meta" style={{ minWidth: 0, textAlign: 'left', display: 'flex', flexDirection: 'column' }}>
              <span translate="no" style={{ fontWeight: 600, fontSize: '14px', color: colors.textPrimary, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {currentUser.full_name || currentUser.username}
              </span>
            </div>
          </button>
          {/* 44px hit areas. These were 23x23 -- the smallest controls in the
              product, and the audit counted them on every signed-in page. */}
          <div className="sidebar-user-actions" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <IconButton onClick={onToggleDark} label={isDark ? "Switch to light mode" : "Switch to dark mode"} colors={colors}>
              {isDark ? <Sun size={16} /> : <Moon size={16} />}
            </IconButton>
            <IconButton onClick={onSettingsClick} label="Settings" colors={colors} active={onPath('/settings')}>
              <Settings size={16} />
            </IconButton>
            {/* *** THE APP HAD NO SIGN-OUT AT ALL. ***
                App.tsx built the handler and TopBar renamed it `_onLogout` and
                dropped it, so on a shared machine there was no way to end a
                session from the UI. This is that handler, finally rendered. */}
            <IconButton onClick={onLogout} label="Sign out" colors={colors}>
              <LogOut size={16} />
            </IconButton>
          </div>
        </div>
      )}
    </nav>
  );
}

/** A row in the "Use these first" card: the count leads, in its status colour. */
function AttentionRow({ icon, count, tone, label, active, onClick, colors }: { icon: ReactNode; count: number; tone: string; label: string; active: boolean; onClick: () => void; colors: ReturnType<typeof getColors> }) {
  return (
    <button type="button" className="sidebar-nav-item" onClick={onClick} aria-pressed={active} title={label} aria-label={(count === 1 ? `${label}, ${count} item` : `${label}, ${count} items`)}
      style={{ display: 'flex', alignItems: 'center', gap: '10px', width: '100%', minHeight: '44px', padding: '0 10px', borderRadius: borderRadius.md, border: 0, cursor: 'pointer', fontFamily: 'inherit', textAlign: 'left',
        background: active ? colors.accentBg : 'transparent', color: colors.textPrimary, fontSize: '14px', fontWeight: active ? 600 : 500, transition: 'background 150ms var(--ease-out)' }}
      onMouseEnter={e => { if (!active) e.currentTarget.style.background = colors.card; }}
      onMouseLeave={e => { e.currentTarget.style.background = active ? colors.accentBg : 'transparent'; }}>
      <span className="sidebar-attn-icon" style={{ color: tone, display: 'flex' }} aria-hidden="true">{icon}</span>
      <span className="sidebar-attn-count" style={{ minWidth: '24px', fontSize: '18px', fontWeight: 700, color: tone, fontVariantNumeric: 'tabular-nums' }}>{format.number(count)}</span>
      <span className="sidebar-label" style={{ flex: 1 }}>{label}</span>
      <ChevronRight className="sidebar-label" size={16} aria-hidden="true" color={colors.textTertiary} />
    </button>
  );
}

function IconButton({ onClick, label, colors, children, active = false }: { onClick: () => void; label: string; colors: ReturnType<typeof getColors>; children: ReactNode; active?: boolean }) {
  return (
    <button
      onClick={onClick}
      title={label}
      aria-label={label}
      aria-current={active ? 'page' : undefined}
      style={{
        // Settings is a page inside the shell now (2026-12-03), so its button shows when you are on it.
        background: active ? colors.accentBg : 'none', border: `1px solid ${active ? colors.primary : colors.border}`, cursor: 'pointer', color: active ? colors.primaryDark : colors.textSecondary,
        flex: '1 1 44px', minWidth: '44px', height: '44px',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        borderRadius: borderRadius.sm,
      }}
    >
      {children}
    </button>
  );
}

function NavGroup({ title, count, icon, children, colors, defaultOpen = false }: NavGroupProps) {
  const [isOpen, setIsOpen] = useState(defaultOpen);
  return (
    <div>
      <button
        type="button"
        className="sidebar-nav-item"
        onClick={() => setIsOpen(o => !o)}
        aria-expanded={isOpen}
        title={title}
        style={{ display: 'flex', alignItems: 'center', gap: '10px', width: '100%', minHeight: '44px', padding: '0 12px', borderRadius: borderRadius.md,
          background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'inherit', color: colors.textPrimary, fontSize: '14px', fontWeight: 500 }}
      >
        <span className="sidebar-rail-only" aria-hidden="true">{icon}</span>
        <span className="sidebar-label" style={{ flex: 1, textAlign: 'left' }}>{title}</span>
        <span className="sidebar-count" style={{ fontSize: '13px', color: colors.textTertiary, fontVariantNumeric: 'tabular-nums' }}>{format.number(count)}</span>
        <span className="sidebar-label" style={{ display: 'flex', color: colors.textTertiary, transition: 'transform 200ms var(--ease-out)', transform: isOpen ? 'rotate(0deg)' : 'rotate(-90deg)' }} aria-hidden="true">
          <ChevronDown size={16} />
        </span>
      </button>
      {isOpen && <div style={{ paddingLeft: '8px' }}>{children}</div>}
    </div>
  );
}

function NavRow({ id, icon, label, count, active, onClick, colors, href, userContent }: NavRowProps) {
  const [hover, setHover] = useState(false);

  const style = {
    display: 'flex', alignItems: 'center', gap: '10px',
    // 44px minimum: these rows are the primary nav and were 38px tall.
    padding: '11px 12px', minHeight: '44px', boxSizing: 'border-box' as const,
    width: '100%', textAlign: 'left' as const, textDecoration: 'none',
    borderRadius: borderRadius.md, cursor: 'pointer', fontSize: '14px',
    marginBottom: '2px', border: 'none', fontFamily: 'inherit',
    // Active is a quiet surface with an accent icon (redesign 2026-12-03), not the full amber fill.
    background: active ? colors.accentBg : (hover ? colors.background : 'transparent'),
    color: active ? colors.textPrimary : colors.textSecondary,
    fontWeight: active ? 600 : 500,
    transition: 'background 150ms var(--ease-out), color 150ms var(--ease-out)',
  };

  const inner = (
    <>
      {typeof icon === 'string' ? <Glyph emoji={icon} size={16} /> : <span style={{ display: 'flex', color: active ? colors.primaryDark : 'inherit' }}>{icon}</span>}
      {/* .sidebar-label is hidden in the 768-1024px icon-rail band (App.css);
          aria-label on the control is what keeps it identifiable there, and
          title is what a sighted mouse user gets. */}
      <span className="sidebar-label" style={{ flex: 1 }} translate={userContent ? 'no' : undefined}>{label}</span>
      {count !== undefined && count > 0 && (
        <span className="sidebar-count" style={{ color: colors.textTertiary, fontSize: '13px', fontVariantNumeric: 'tabular-nums' }}>
          {format.number(count)}
        </span>
      )}
    </>
  );

  const shared = {
    id,
    className: 'sidebar-nav-item',
    title: label,
    // A location/category name is the user's own data; keep translators off the whole control.
    translate: userContent ? ('no' as const) : undefined,
    'aria-label': count !== undefined && count > 0 ? (count === 1 ? `${label}, ${count} item` : `${label}, ${count} items`) : label,
    onMouseEnter: () => setHover(true),
    onMouseLeave: () => setHover(false),
    style,
  };

  // A route row is a real link: middle-click and open-in-new-tab work, and the
  // destination shows in the status bar. A filter row is not — the filter lives
  // in component state, not the URL, so an href would navigate somewhere that
  // does not reproduce what the click does.
  if (href) {
    return (
      <a
        {...shared}
        href={href}
        aria-current={active ? 'page' : undefined}
        onClick={(e) => {
          // Let the browser handle modified clicks so "open in new tab" works.
          if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
          e.preventDefault();
          onClick();
        }}
      >
        {inner}
      </a>
    );
  }

  return (
    <button {...shared} type="button" aria-pressed={active} onClick={onClick}>
      {inner}
    </button>
  );
}

export default Sidebar;
