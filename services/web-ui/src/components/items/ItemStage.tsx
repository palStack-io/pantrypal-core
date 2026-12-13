/**
 * The item's picture area on Core until item pictures arrive (catch-up Task 5): the item's own photo when it has one,
 * otherwise its category icon on a quiet ground, with an overlay (the days tag) on top.
 */
import type { CSSProperties, ReactNode } from 'react';
import Glyph from '../ui/Glyph';
import { getEmojiForCategory } from '../../defaults';
import { useTheme } from '../../context/ThemeContext';
import { getColors } from '../../colors';
import type { Item } from '../../types';

export default function ItemStage({ item, height = 'auto', overlay }: { item: Item; height?: string; overlay?: ReactNode }) {
  const { isDark, highContrast } = useTheme();
  const colors = getColors(isDark, highContrast);
  const style: CSSProperties = { position: 'relative', height: height === 'auto' ? '100%' : height, minHeight: '160px', background: colors.background, overflow: 'hidden', borderRadius: 'inherit' };
  return (
    <div style={style} data-testid="item-stage">
      {item.image_url ? (
        <img src={item.image_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
      ) : (
        <span aria-hidden="true" style={{ position: 'absolute', right: '-20px', bottom: '-24px', color: colors.textTertiary, opacity: 0.5, lineHeight: 0 }}>
          <Glyph emoji={getEmojiForCategory(item.category ?? '')} size={140} style={{ strokeWidth: 1 }} />
        </span>
      )}
      {overlay && <div style={{ position: 'absolute', left: '12px', bottom: '12px' }}>{overlay}</div>}
    </div>
  );
}
