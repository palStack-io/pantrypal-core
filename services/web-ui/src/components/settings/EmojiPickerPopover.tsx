import { useState } from 'react';
import * as Popover from '@radix-ui/react-popover';
import { getColors, spacing, borderRadius } from '../../colors';
import { useTheme } from '../../context/ThemeContext';

const EMOJI_CATEGORIES = [
  { icon: '🍎', label: "Fruits", emojis: ['🍎','🍊','🍋','🍋‍🟩','🍇','🍓','🫐','🍒','🍑','🥭','🍍','🥥','🥝','🍅','🫒','🍈','🍌','🍉','🍏','🍐','🍆','🫑','🥑'] },
  { icon: '🥦', label: "Veggies", emojis: ['🥕','🥦','🥬','🧅','🧄','🥔','🌽','🌶️','🫚','🧅','🍠','🥒','🫛','🍄','🌰','🫘','🥗'] },
  { icon: '🍳', label: "Cooked", emojis: ['🍳','🥘','🫕','🍲','🍜','🍝','🍛','🍱','🥡','🍣','🍤','🦐','🦞','🦀','🐟','🍖','🍗','🥩','🥓','🌮','🌯','🫔','🥙','🍔','🌭','🍟','🍕','🥪'] },
  { icon: '🍞', label: "Bakery", emojis: ['🍞','🥐','🥨','🧀','🥚','🧇','🥞','🧈','🥯','🫓','🧁','🍰','🎂','🍩','🍪','🍫','🍬','🍭','🍮','🍯','🧆','🫔'] },
  { icon: '🥤', label: "Drinks", emojis: ['☕','🍵','🧃','🥛','🧋','🍶','🍺','🍻','🥂','🍷','🍸','🍹','🍾','🧉','🥤','💧','🫖','🧊','🍼'] },
  { icon: '🏠', label: "Home", emojis: ['🏠','🏡','🏘️','🏚️','🛖','🏗️','🏢','🏬','🏪','⛺','🗄️','🗃️','🚪','🪟','🪞','🛁','🚿','🧺','🪣','🚽','📦','🛒'] },
  { icon: '🍽️', label: "Kitchen", emojis: ['🍽️','🥄','🍴','🔪','🫙','🧂','🧰','🔧','💡','🕯️','🪔','🧯','🧹','🧼','🧻','🧴','✂️','📌','📎','📏','📐'] },
  { icon: '📦', label: "Storage", emojis: ['📦','🗃️','🗄️','🗑️','🧺','🪣','📁','📂','🗂️','🔖','🏷️','📍','🛍️','💼','🎒','🧳','👜','📬','📮','🪤'] },
  { icon: '🌿', label: "Nature", emojis: ['🌱','🌿','🍃','🍀','🍁','🍂','🌾','🌵','🌴','🌳','🌲','🪴','🌺','🌸','🌼','🌻','🌹','🌷','💐','🍄','🌰','🌊','🏔️','⛰️','🌋','🏝️','🏜️','🌅','☀️','🌈','❄️','🔥','💨'] },
  { icon: '🐾', label: "Animals", emojis: ['🐄','🐖','🐔','🐟','🦐','🦀','🦞','🐓','🥩','🐑','🐇','🦌','🐗','🦃','🦆','🐠','🦑','🦪','🥚','🧀','🍯','🐝','🌻','🌾'] },
  { icon: '🔧', label: "Tools", emojis: ['🔧','🔨','⚙️','🗝️','🔑','🪝','🧰','🪛','🔩','🪜','🧲','🔦','🛠️','⛏️','🪚','🔬','🔭','⚗️','🧪','🧫','🧬','💊','💉','🩺','🩹','🏥'] },
  { icon: '💛', label: "Symbols", emojis: ['❤️','🧡','💛','💚','💙','💜','🖤','🤍','🤎','💗','💖','⭐','🌟','✨','💫','🔥','🎯','✅','⚠️','🔴','🟠','🟡','🟢','🔵','🟣','⚫','⚪','🔶','🔷','💠','🎁','🎉','🎊','🏆','🥇','🥈','🥉','🎖️','🏅'] },
];

export function EmojiPickerPopover({ value, onChange }: { value: string; onChange: (emoji: string) => void }) {
  const { isDark, highContrast } = useTheme();
  const colors = getColors(isDark, highContrast);
  const [open, setOpen] = useState(false);
  const [activeCategory, setActiveCategory] = useState(0);
  // Radix Popover (2026-11-11): Escape and outside click close it and focus
  // returns to the trigger; the trigger carries aria-expanded/aria-controls.
  // Before, only a mousedown outside closed it.
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
      <button
        type="button"
        aria-label="Pick an emoji"
        style={{
          width: '52px',
          height: '44px',
          fontSize: '22px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          borderRadius: borderRadius.sm,
          border: `2px solid ${open ? colors.primary : colors.border}`,
          backgroundColor: colors.card,
          cursor: 'pointer',
          marginRight: spacing.sm,
          flexShrink: 0,
        }}
        title="Pick an emoji"
      >
        {value || '?'}
      </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content align="start" sideOffset={6} collisionPadding={8} style={{
          zIndex: 1000,
          backgroundColor: colors.card,
          border: `1px solid ${colors.border}`,
          borderRadius: borderRadius.md,
          boxShadow: '0 8px 24px rgba(0,0,0,0.18)',
          width: '320px',
          overflow: 'hidden',
        }}>
          {/* Category tabs */}
          <div style={{
            display: 'flex',
            overflowX: 'auto',
            borderBottom: `1px solid ${colors.border}`,
            padding: '4px 4px 0',
            gap: '2px',
            scrollbarWidth: 'none',
          }}>
            {EMOJI_CATEGORIES.map((cat, i) => (
              <button
                key={i}
                type="button"
                onClick={() => setActiveCategory(i)}
                title={cat.label}
                aria-label={cat.label}
                aria-pressed={activeCategory === i}
                style={{
                  background: activeCategory === i ? colors.primary : 'transparent',
                  border: 'none',
                  borderRadius: `${borderRadius.sm} ${borderRadius.sm} 0 0`,
                  padding: '4px 8px',
                  fontSize: '16px',
                  cursor: 'pointer',
                  flexShrink: 0,
                  opacity: activeCategory === i ? 1 : 0.6,
                }}
              >
                {cat.icon}
              </button>
            ))}
          </div>
          {/* Emoji grid */}
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(8, 1fr)',
            gap: '2px',
            padding: '8px',
            maxHeight: '200px',
            overflowY: 'auto',
          }}>
            {EMOJI_CATEGORIES[activeCategory].emojis.map((emoji, i) => (
              <button
                key={i}
                type="button"
                onClick={() => { onChange(emoji); setOpen(false); }}
                style={{
                  background: value === emoji ? colors.primary : 'transparent',
                  border: 'none',
                  borderRadius: borderRadius.sm,
                  fontSize: '20px',
                  padding: '4px',
                  cursor: 'pointer',
                  lineHeight: 1.3,
                  transition: 'background 0.1s var(--ease-out)',
                }}
                onMouseEnter={(e) => { if (value !== emoji) e.currentTarget.style.background = colors.background; }}
                onMouseLeave={(e) => { if (value !== emoji) e.currentTarget.style.background = 'transparent'; }}
                title={emoji}
              >
                {emoji}
              </button>
            ))}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
