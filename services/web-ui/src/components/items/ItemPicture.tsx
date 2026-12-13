import { useRef, useState, type ReactNode } from 'react';
import { Camera, ImageOff, RotateCcw, Trash2 } from 'lucide-react';
import { useTheme } from '../../context/ThemeContext';
import { getColors, getFamilyTints, borderRadius, typography } from '../../colors';
import { getEmojiForCategory } from '../../defaults';
import Glyph from '../ui/Glyph';
import { familyOf, pictureFor } from './cardTime';
import { reportItemPicture, removeItemPhoto, showItemPictureAgain, uploadItemPhoto, type PictureReason } from '../../api';
import { useToast } from '../Toast';
import type { Item } from '../../types';

/**
 * The item's picture in the edit sheet (2026-11-29, Harun: "an option in edit to add new images or state it's a wrong
 * image so we can learn").
 *
 * - Add a photo: the household's own photo, seen by everyone in the pantry (replaces the shipped picture).
 * - Wrong picture: this item shows its category icon from now on, and a report (name, picture, reason) goes to the
 *   team, who fix the catalogue. Never removed for everyone automatically. Undo puts the shipped picture back.
 */
export default function ItemPicture({ item, onChanged, height = 'clamp(160px, 30vw, 200px)', overlay }: {
  item: Item;
  onChanged: (next: Item) => void;
  /** The picture's height (the item page draws it taller, 2026-12-08). */
  height?: string;
  /** Laid on the picture's bottom-left corner (the item page's days tag); the "Our picture" badge moves to the top. */
  overlay?: ReactNode;
}) {
  const { isDark, highContrast } = useTheme();
  const colors = getColors(isDark, highContrast);
  const toast = useToast();
  const file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);

  const picture = pictureFor(item, isDark);
  const [ink, ground] = getFamilyTints(isDark)[familyOf(item.category)];

  const run = async (work: () => Promise<Item>, done: string) => {
    setBusy(true);
    try {
      onChanged(await work());
      toast.success(done);
    } catch {
      toast.error("We couldn't change the picture. Mind trying again?");
    } finally {
      setBusy(false);
      setAsking(false);
    }
  };

  const onFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (f) void run(() => uploadItemPhoto(item.id, f), "Photo added. Everyone in the pantry sees it.");
  };
  const report = (reason: PictureReason) => run(() => reportItemPicture(item.id, reason), "Thanks. It's hidden on this item, and we'll fix the picture.");

  const btn = { display: 'inline-flex', alignItems: 'center', gap: '6px', minHeight: '36px', padding: '0 12px',
    borderRadius: borderRadius.md, border: `1px solid ${colors.borderDark}`, background: 'transparent',
    color: colors.textPrimary, font: 'inherit', fontSize: typography.size.sm, fontWeight: 600, cursor: 'pointer' } as const;

  return (
    <section aria-label="Picture" data-testid="item-picture" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
      <div style={{ position: 'relative', height, borderRadius: borderRadius.lg, overflow: 'hidden', background: picture && !picture.own ? 'transparent' : ground }}>
        {picture ? (
          <img src={picture.src} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'center 60%', display: 'block' }} />
        ) : (
          <span aria-hidden="true" style={{ position: 'absolute', right: '-20px', bottom: '-26px', color: ink, opacity: 0.55, lineHeight: 0 }}>
            <Glyph emoji={getEmojiForCategory(item.category ?? '')} size={120} style={{ strokeWidth: 1 }} />
          </span>
        )}
        <span style={{ position: 'absolute', left: '8px', ...(overlay ? { top: '8px' } : { bottom: '8px' }), fontSize: typography.size.xs, fontWeight: 600, padding: '3px 8px', borderRadius: borderRadius.full, background: colors.card, color: colors.textSecondary }}>
          {picture?.own ? "Your photo" : picture ? "Our picture" : item.picture_hidden ? "Hidden on this item" : "No picture"}
        </span>
        {overlay}
      </div>

      <input ref={file} type="file" accept="image/*" capture="environment" hidden onChange={onFile} />
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
        <button type="button" style={btn} disabled={busy} onClick={() => file.current?.click()}>
          <Camera size={16} aria-hidden="true" /> {picture?.own ? "Replace photo" : "Add a photo"}
        </button>
        {picture?.own && (
          <button type="button" style={btn} disabled={busy} onClick={() => run(() => removeItemPhoto(item.id), "Photo removed.")}>
            <Trash2 size={16} aria-hidden="true" /> Remove my photo
          </button>
        )}
        {picture && !picture.own && !asking && (
          <button type="button" style={btn} disabled={busy} onClick={() => setAsking(true)} aria-expanded={false}>
            <ImageOff size={16} aria-hidden="true" /> Wrong picture
          </button>
        )}
        {item.picture_hidden && !picture?.own && (
          <button type="button" style={btn} disabled={busy} onClick={() => run(() => showItemPictureAgain(item.id), "Our picture is back.")}>
            <RotateCcw size={16} aria-hidden="true" /> Show our picture again
          </button>
        )}
      </div>

      {asking && (
        <div role="group" aria-label="What's wrong with it?" style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <span style={{ fontSize: typography.size.sm, color: colors.textSecondary }}>What's wrong with it?</span>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
            <button type="button" style={btn} disabled={busy} onClick={() => report('not_this_item')}>It's not this item</button>
            <button type="button" style={btn} disabled={busy} onClick={() => report('looks_off')}>It looks off</button>
            <button type="button" style={{ ...btn, border: 'none', color: colors.textSecondary }} onClick={() => setAsking(false)}>Cancel</button>
          </div>
        </div>
      )}
    </section>
  );
}
