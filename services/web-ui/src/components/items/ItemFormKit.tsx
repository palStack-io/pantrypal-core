import { span, pictureFor } from './cardTime';
import { useState, type CSSProperties, type ReactNode } from 'react';
import { Archive, Box, ChevronDown, Info, Minus, Plus, Refrigerator, Snowflake, X } from 'lucide-react';
import type { ColorScheme } from '../../colors';
import { getFreshness } from '../../colors';
import { formatDate, getDaysUntilExpiry, getFreshnessState } from '../../utils/dateUtils';
import { DialogTitle } from '../ui/DialogLayer';
import './itemForm.css';

/**
 * The item form kit (form-kit wave, 2026-11-18): the pieces the Add and Edit item dialogs share, so both read as one
 * family with gatherPal's and finPal's forms: a live preview of the card, big location tiles, one stepper for how
 * many, everything rare behind "More options", and one filled button.
 */

/** The theme's tokens as CSS variables on the dialog, so itemForm.css follows light, dark and high contrast. */
export function kitVars(colors: ColorScheme, isDark: boolean): CSSProperties {
  return {
    '--ik-primary': colors.primary,
    // Ink on a tinted ground: the light primary already clears AA there; in dark the amber does too.
    '--ik-primary-ink': isDark ? colors.primary : colors.primaryDark,
    '--ik-on-primary': colors.onPrimary,
    '--ik-text': colors.textPrimary,
    '--ik-text2': colors.textSecondary,
    '--ik-text3': colors.textTertiary,
    '--ik-card': colors.card,
    '--ik-ground': isDark ? colors.cardHover : '#f5f2ee',
    '--ik-accent-bg': isDark ? 'rgba(245, 158, 11, 0.10)' : '#f8f3ec',
    '--ik-foot-bg': isDark ? colors.card : '#fcfbf9',
    '--ik-border': colors.border,
    '--ik-border-strong': colors.borderDark,
    '--ik-ring': isDark ? 'rgba(245, 158, 11, 0.22)' : 'rgba(168, 89, 10, 0.12)',
    '--ik-danger': colors.danger,
    '--ik-danger-bg': colors.expiredBg,
    // Keep it longer (2026-12-08): the longest storage time and the leaf.
    '--ik-good': colors.success,
    '--ik-good-bg': isDark ? 'rgba(127, 193, 148, 0.10)' : '#eef5ef',
  } as CSSProperties;
}

type Place = 'fridge' | 'freezer' | 'pantry' | 'other';

/** Which kind of place a household's own location name is, for its icon and preview tint. */
export function placeKind(name: string): Place {
  const n = (name || '').toLowerCase();
  if (/freez|congel/.test(n)) return 'freezer';
  if (/fridge|refrig|nevera|refri/.test(n)) return 'fridge';
  if (/pantry|cupboard|shelf|despensa|alacena|armario/.test(n)) return 'pantry';
  return 'other';
}

function PlaceIcon({ name, size = 20 }: { name: string; size?: number }) {
  const kind = placeKind(name);
  const Icon = kind === 'fridge' ? Refrigerator : kind === 'freezer' ? Snowflake : kind === 'pantry' ? Archive : Box;
  return <Icon size={size} strokeWidth={1.8} aria-hidden="true" />;
}

/** Title row: the dialog's name and a quiet close button. */
export function KitHead({ title, onClose, children }: { title: string; onClose: () => void; children?: ReactNode }) {
  return (
    <div className="ik-head">
      <DialogTitle as="h2">{title}</DialogTitle>
      {children}
      <button type="button" className="ik-close" onClick={onClose} aria-label="Close">
        <X size={16} strokeWidth={2.2} aria-hidden="true" />
      </button>
    </div>
  );
}

interface PreviewProps {
  name: string;
  brand?: string;
  category?: string;
  location: string;
  quantity: number;
  expiry: string;
  isDark: boolean;
  /** The shipped pantry picture this name matches (GET /api/items/picture-key), if any. */
  pictureKey?: string | null;
}

/** The card this item will be on the Inventory page, drawn as it is typed. */
export function ItemPreview({ name, brand, location, quantity, expiry, isDark, pictureKey }: PreviewProps) {
  const days = getDaysUntilExpiry(expiry);
  const fresh = getFreshness(isDark)[getFreshnessState(expiry)];
  const daysText = days == null ? null
    : days < 0 ? "Expired"
    : days === 0 ? "Best used today"
    : days === 1 ? "Best used by tomorrow"
    : days < 14 ? (days === 1 ? `${days} day left` : `${days} days left`)
    // Same spans as the card's shelf tag (cardTime.span): "2 years", not "730 days" (2026-11-29).
    : `${(() => { const s = span(days)!; return `${s.num} ${(({"days": (Number(s.num) === 1 ? `day` : `days`), "months": (Number(s.num) === 1 ? `month` : `months`), "today": `Today`, "weeks": (Number(s.num) === 1 ? `week` : `weeks`), "years": (Number(s.num) === 1 ? `year` : `years`)}) as Record<string, string>)[String(s.unit)] ?? ''}`; })()} left`;
  // Design pass 2026-12-03 (option B, Harun): the preview is the real card. The item's own picture from the pantry
  // picture set as the name is typed, the days pill on it, then where it lives and how many, then the date in words.
  const pic = pictureFor({ image_url: null, picture_key: pictureKey ?? null }, isDark);
  const meta = [location, `×${quantity}`, brand?.trim()].filter(Boolean).join(' · ');
  const dateLine = !expiry ? "No use-by date yet"
    : days != null && days < 0 ? `Past its date since ${formatDate(expiry)}`
    : `Good until ${formatDate(expiry)}`;

  return (
    <div className="ik-preview" data-testid="item-preview" style={{ '--ik-days-bg': fresh.bg, '--ik-days-fg': fresh.fg } as CSSProperties}>
      <div className="ik-preview-pic">
        {pic ? <img src={pic.src} alt="" data-testid="item-preview-picture" /> : <span className="ik-preview-pic-empty" aria-hidden="true">{location ? <PlaceIcon name={location} size={28} /> : <Box size={28} strokeWidth={1.6} />}</span>}
        {daysText && <span className="ik-days-pill">{daysText}</span>}
      </div>
      <div>
        <div className={`ik-preview-name${name.trim() ? '' : ' ik-empty'}`} translate="no">{name.trim() || "New item"}</div>
        <div className="ik-preview-meta" translate="no">{meta}</div>
        <div className="ik-preview-date" style={expiry ? undefined : { color: 'var(--ik-text2)' }}>{dateLine}</div>
      </div>
    </div>
  );
}

export function AsideNote({ children }: { children: ReactNode }) {
  return <div className="ik-aside-note"><Info size={16} strokeWidth={2} aria-hidden="true" /><span>{children}</span></div>;
}

interface TilesProps {
  options: string[];
  /** Show only this many places first, most used first (see `ranked`), with "N more places" for the rest. */
  limit?: number;
  /** Place names, most used first. Places not in it keep their order after the ranked ones. */
  ranked?: string[];
  value: string;
  onChange: (v: string) => void;
  onCreate?: (name: string) => void;
  invalid?: boolean;
  labelId: string;
}

/** Where it lives, as tiles: a household has a handful of places and picks one on nearly every add. */
export function LocationTiles({ options, value, onChange, onCreate, invalid, labelId, limit, ranked }: TilesProps) {
  const [adding, setAdding] = useState(false);
  const [showAll, setShowAll] = useState(false);
  // Design pass 2026-12-03: eleven big tiles became the places this pantry uses most, as pills, plus "N more places".
  const order = ranked?.length ? [...ranked.filter(r => options.includes(r)), ...options.filter(o => !ranked.includes(o))] : options;
  const head = limit && !showAll ? order.slice(0, limit) : order;
  const shown = value && !head.includes(value) && order.includes(value) ? [...head, value] : head;
  const hidden = order.length - shown.length;
  const [draft, setDraft] = useState('');
  const commit = () => {
    const name = draft.trim();
    if (name && onCreate) { onCreate(name); onChange(name); }
    setDraft(''); setAdding(false);
  };
  return (
    <div role="radiogroup" aria-labelledby={labelId} className={`ik-tiles${limit ? ' ik-pills' : ''}${invalid ? ' ik-invalid' : ''}`}>
      {shown.map(o => (
        <button key={o} type="button" role="radio" aria-checked={o === value} className="ik-tile" onClick={() => onChange(o)} title={o}>
          <PlaceIcon name={o} />
          <span translate="no">{o}</span>
        </button>
      ))}
      {hidden > 0 && (
        <button type="button" className="ik-tile ik-tile-more" onClick={() => setShowAll(true)}>
          <span>{(hidden === 1 ? `${hidden} more place` : `${hidden} more places`)}</span>
        </button>
      )}
      {onCreate && !adding && (
        <button type="button" className="ik-tile ik-tile-new" onClick={() => setAdding(true)}>
          <Plus size={20} strokeWidth={1.8} aria-hidden="true" />
          <span>New location</span>
        </button>
      )}
      {onCreate && adding && (
        <input
          autoFocus className="ik-input ik-tile-input" value={draft} aria-label="New location" placeholder="New location"
          onChange={e => setDraft(e.target.value)} onBlur={commit}
          onKeyDown={e => {
            if (e.key === 'Enter') { e.preventDefault(); commit(); }
            if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setDraft(''); setAdding(false); }
          }}
        />
      )}
    </div>
  );
}

/** How many: minus, the number (typeable), plus. Never below 1. */
export function QtyStepper({ id, value, onChange, invalid }: { id: string; value: number; onChange: (n: number) => void; invalid?: boolean }) {
  return (
    <div className="ik-stepper" aria-invalid={invalid || undefined}>
      <button type="button" onClick={() => onChange(Math.max(1, value - 1))} disabled={value <= 1} aria-label="Decrease quantity"><Minus size={16} aria-hidden="true" /></button>
      <input id={id} type="number" inputMode="numeric" min={1} value={value} onChange={e => onChange(Math.max(1, parseInt(e.target.value) || 1))} />
      <button type="button" onClick={() => onChange(value + 1)} aria-label="Increase quantity"><Plus size={16} aria-hidden="true" /></button>
    </div>
  );
}

/** One line that opens the rare fields, with a summary of what is already filled in. */
export function MoreToggle({ open, onToggle, summary, panelId }: { open: boolean; onToggle: () => void; summary: string; panelId: string }) {
  return (
    <button type="button" className="ik-more" aria-expanded={open} aria-controls={panelId} onClick={onToggle}>
      {open ? <ChevronDown className="ik-chev" size={18} strokeWidth={2} aria-hidden="true" /> : <Plus size={18} strokeWidth={2} aria-hidden="true" />}
      <span className="ik-more-title">More options</span>
      <span className="ik-more-summary">{summary}</span>
    </button>
  );
}

export function KitField({ label, htmlFor, labelId, error, children }: { label: string; htmlFor?: string; labelId?: string; error?: string; children: ReactNode }) {
  return (
    <div className="ik-field">
      {htmlFor ? <label className="ik-label" htmlFor={htmlFor} id={labelId}>{label}</label> : <span className="ik-label" id={labelId}>{label}</span>}
      {children}
      {error && <p className="ik-error" role="alert">{error}</p>}
    </div>
  );
}
