import { useState } from 'react';
import { useChangeDirection } from '../motion/useChange';
import { Link } from 'react-router-dom';
import { Check, Minus, MoreHorizontal, Plus } from 'lucide-react';
import { getColors, borderRadius, getFamilyTints, typography } from '../colors';
import { getExpiryBadgeText, parseLocalDate } from '../utils/dateUtils';
import * as format from '../utils/format';
import { useTheme } from '../context/ThemeContext';
import { getEmojiForCategory } from '../defaults';
import type { Item } from '../types';
import Glyph from './ui/Glyph';
import ChoicePopover from './ChoicePopover';
import { RevealImage } from './ui/RevealImage';
import { Lift } from '../vendor/palstack-motion-kit';
import { familyOf, pictureFor } from './items/cardTime';
import { useTimeWords } from './items/useTimeWords';

interface ItemCardProps {
  item: Item;
  onEdit: (item: Item) => void;
  /** Clicking the card opens the item's page (2026-12-08); the menu's Edit still opens the form. Defaults to onEdit. */
  onOpen?: (item: Item) => void;
  onDelete: (item: Item) => void;
  onQRLabel?: (item: Item) => void;
  onSelect?: (item: Item) => void;
  isSelected?: boolean;
  onQuantityChange?: (id: number | string, qty: number) => void;
  /** The one card (per session) that gets the calm expiry pulse. */
  nudge?: boolean;
  /** First-render rise (useStagger) from the page. */
  style?: React.CSSProperties;
  /** Leave the place out of the card's line (the page is grouped by place, so the heading already says it). */
  hidePlace?: boolean;
  /** Expiring soon (2026-12-08): the quickest way to save it, and a reload after its freezer button. */
  onChanged?: () => void;
}

/**
 * Inventory card, option E (2026-11-29 polish pass; mockups on the "pantryPal card mockups" canvas, boards E2 and E3).
 *
 * - A picture stage: the household's photo or a shipped pantry picture (cream in light mode, tint in dark), else the
 *   category icon drawn large on its family's tint. Past-date cards fade their picture.
 * - The time is a shelf tag on the seam: solid in its freshness colour within a week or past the date, quiet otherwise.
 * - One house-voice line for near and past dates only ("At its best until Wednesday." / "Use by Wednesday." for a
 *   use-by date / "The date passed 2 days ago. Worth a check.").
 * - Option A (Harun, 2026-12-03): only the days tag sits on the picture. Place, count and the note are one line under the
 *   name ("Refrigerator · ×2 · Salted"); the place drops out when the page is grouped by place. The stepper and the
 *   select box still appear on the picture on hover or focus (always on touch).
 * - Clicking the card opens the item. Selecting is the checkbox only (it used to select on any click).
 * - Past-date cards offer "Check it", the check-in page: Used it / Tossed there remove the item, so they are not one
 *   stray click away on a card.
 */
/** Core gets the check-in page with catch-up Task 6, which flips this. */
const CHECK_IN_AVAILABLE = false;

export function ItemCard({ item, onEdit, onOpen, onDelete, onQRLabel, onSelect, isSelected, onQuantityChange, nudge, style, hidePlace, onChanged }: ItemCardProps) {
  const { isDark, highContrast } = useTheme();
  const colors = getColors(isDark, highContrast);
  const tints = getFamilyTints(isDark);
  const [menuOpen, setMenuOpen] = useState(false);
  const [pictureFailed, setPictureFailed] = useState(false);

  const { tone, tag, tagUnit, voiceText, flagged, expired } = useTimeWords(item);
  const picture = pictureFailed ? null : pictureFor(item, isDark);
  const [ink, ground] = tints[familyOf(item.category)];
  const landing = !!item._landAt && Date.now() - item._landAt < 1500;
  const qty = item.quantity || 1;
  const qtyDir = useChangeDirection(qty);

  const note = item.opened_on ? `Opened ${format.date(parseLocalDate(item.opened_on), { month: 'short', day: 'numeric' })}`
    : item.frozen_on ? `Frozen ${format.date(parseLocalDate(item.frozen_on), { month: 'short', day: 'numeric' })}`
    : item.notes || null;
  // One quiet line under the name: place, count, then the note (the add dialog's preview builds the same line).
  const meta = [hidePlace ? null : item.location, `×${qty}`, note].filter(Boolean).join(' · ');

  const pill = { fontSize: typography.size.xs, fontWeight: typography.weight.semibold, padding: '3px 9px', borderRadius: borderRadius.full, background: colors.card, color: colors.textPrimary, boxShadow: '0 1px 2px rgba(0,0,0,0.18)', whiteSpace: 'nowrap' as const, fontVariantNumeric: 'tabular-nums' as const };
  const stepBtn = { width: '40px', height: '40px', border: 'none', borderRadius: borderRadius.full, background: 'transparent', cursor: 'pointer', color: colors.textSecondary, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0 } as const;

  return (
    <Lift
      as="article"
      className={['pp-item-card', isSelected ? 'is-selected' : '', landing ? 'pp-land' : nudge ? 'pp-breathe' : ''].filter(Boolean).join(' ')}
      style={{ background: colors.card, borderRadius: borderRadius.xl, border: isSelected ? `1.5px solid ${colors.primary}` : `1px solid ${colors.border}`, overflow: 'hidden', display: 'flex', flexDirection: 'column', cursor: 'pointer', position: 'relative', ...style }}
      onClick={() => (onOpen ?? onEdit)(item)}
    >
      <div className="pp-card-stage" style={{ position: 'relative', height: '128px', background: picture && !picture.own ? 'transparent' : ground, flexShrink: 0 }}>
        <div aria-hidden="true" className="pp-card-art" style={{ position: 'absolute', inset: 0, overflow: 'hidden', ...(expired ? { filter: 'grayscale(1)', opacity: 0.45 } : {}) }}>
          {picture ? (
            <RevealImage src={picture.src} alt="" loading="lazy" decoding="async" width={384} height={128} onFail={() => setPictureFailed(true)}
              style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'center 60%', display: 'block' }} />
          ) : (
            <span style={{ position: 'absolute', right: '-24px', bottom: '-30px', color: ink, opacity: 0.55, lineHeight: 0 }}>
              <Glyph emoji={getEmojiForCategory(item.category ?? '')} size={124} style={{ strokeWidth: 1 }} />
            </span>
          )}
        </div>

        <div style={{ position: 'absolute', top: '10px', left: '10px', right: '10px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0 }}>
            {onSelect && (
              <button
                type="button"
                role="checkbox"
                aria-checked={!!isSelected}
                aria-label={`Select ${item.name}`}
                className="pp-card-check"
                onClick={(e) => { e.stopPropagation(); onSelect(item); }}
                // 44px hit area around the 20px box (sweep 2026-11-29: was 28px); the margin keeps the row where it was.
                style={{ width: '44px', height: '44px', margin: '-8px -4px -8px -8px', padding: 0, border: 'none', background: 'transparent', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
              >
                <span aria-hidden="true" style={{ width: '20px', height: '20px', borderRadius: borderRadius.sm, border: `1.5px solid ${isSelected ? colors.primary : colors.borderDark}`, background: isSelected ? colors.primary : colors.card, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  {isSelected && <Check size={13} color={colors.onPrimary} strokeWidth={3} />}
                </span>
              </button>
            )}
          </div>
          {onQuantityChange && (
            <div className="pp-card-stepper" onClick={(e) => e.stopPropagation()} style={{ ...pill, padding: '2px', alignItems: 'center', gap: '2px' }}>
              <button type="button" style={stepBtn} title="Decrease quantity" aria-label="Decrease quantity" onClick={() => onQuantityChange(item.id, Math.max(1, qty - 1))}><Minus size={14} /></button>
              <span key={qty} className={qtyDir ? `pp-tick-${qtyDir}` : undefined} style={{ minWidth: '18px', textAlign: 'center', fontSize: typography.size.sm, fontWeight: typography.weight.semibold, display: 'inline-block' }}>{qty}</span>
              <button type="button" style={stepBtn} title="Increase quantity" aria-label="Increase quantity" onClick={() => onQuantityChange(item.id, qty + 1)}><Plus size={14} /></button>
            </div>
          )}
        </div>

        {tag && (
          <span
            title={getExpiryBadgeText(item.expiry_date)}
            style={{ position: 'absolute', left: '12px', bottom: '-15px', display: 'flex', alignItems: 'baseline', gap: '5px', padding: '6px 10px 5px', borderRadius: borderRadius.md, boxShadow: '0 1px 3px rgba(0,0,0,0.25)', ...(flagged ? { background: tone.fg, color: isDark ? '#1c1210' : '#ffffff' } : { background: colors.card, color: colors.textPrimary, border: `1px solid ${colors.borderDark}` }) }}
          >
            {tag.num && <span style={{ fontSize: typography.size.xl, fontWeight: typography.weight.bold, letterSpacing: typography.tracking.tight, lineHeight: 1, fontVariantNumeric: 'tabular-nums' }}>{tag.num}</span>}
            <span style={{ fontSize: typography.size.xs, fontWeight: typography.weight.semibold }}>{tagUnit}</span>
          </span>
        )}
      </div>

      <div style={{ padding: tag ? '24px 14px 14px' : '14px', display: 'flex', flexDirection: 'column', gap: '6px', flex: 1 }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: '6px' }}>
          <div style={{ minWidth: 0, flex: 1 }}>
            <h3 translate="no" style={{ margin: 0, fontSize: typography.size.lg, fontWeight: typography.weight.semibold, letterSpacing: typography.tracking.snug, lineHeight: typography.leading.tight, color: colors.textPrimary, overflow: 'hidden', textOverflow: 'ellipsis', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' }}>{item.name}</h3>
            <p translate="no" data-testid="card-meta" style={{ margin: '2px 0 0', fontSize: typography.size.sm, color: colors.textTertiary, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>{meta}</p>
          </div>
          <button
            type="button"
            className="pp-card-more"
            aria-label={`More for ${item.name}`}
            onClick={(e) => { e.stopPropagation(); setMenuOpen(true); }}
            style={{ width: '44px', height: '44px', margin: '-10px -12px -6px 0', border: 'none', borderRadius: borderRadius.md, background: 'transparent', color: colors.textTertiary, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}
          >
            <MoreHorizontal size={18} aria-hidden="true" />
          </button>
        </div>

        {voiceText && <p style={{ margin: 0, fontSize: typography.size.sm, lineHeight: typography.leading.snug, color: tone.fg }}>{voiceText}</p>}
        {!tag && <p style={{ margin: 0, fontSize: typography.size.sm, color: colors.textTertiary }}>No expiry date</p>}
        {/* Keep it longer tips join here with catch-up Task 6. */}

        {/* The check-in page joins with catch-up Task 6; until then the card has no "Check it" link. */}
        {expired && CHECK_IN_AVAILABLE && (
          <Link to="/check-in" onClick={(e) => e.stopPropagation()}
            style={{ alignSelf: 'flex-start', marginTop: '4px', minHeight: '36px', display: 'inline-flex', alignItems: 'center', padding: '0 14px', borderRadius: borderRadius.md, border: `1px solid ${colors.borderDark}`, color: colors.textPrimary, fontSize: typography.size.sm, fontWeight: typography.weight.semibold, textDecoration: 'none' }}>
            Check it
          </Link>
        )}
      </div>

      {menuOpen && (
        // The dialog renders in a portal, but React still bubbles its clicks to the card: stop them here.
        <span onClick={(e) => e.stopPropagation()}>
        <ChoicePopover
          colors={colors}
          title={item.name}
          onDismiss={() => setMenuOpen(false)}
          options={[
            { label: `Edit ${item.name}`, onSelect: () => { setMenuOpen(false); onEdit(item); } },
            ...(item.manually_added && onQRLabel ? [{ label: item.qr_label_generated ? `View QR label for ${item.name}` : `Get QR label for ${item.name}`, onSelect: () => { setMenuOpen(false); onQRLabel(item); } }] : []),
            { label: `Delete ${item.name}`, onSelect: () => { setMenuOpen(false); onDelete(item); } },
          ]}
        />
        </span>
      )}
    </Lift>
  );
}

export default ItemCard;
