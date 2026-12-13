import type { ReactNode } from 'react';

/**
 * Drawn empty states (polish wave 2, G1, 2026-11-30). Hand-built SVG in the jar mark's line style: 2px rounded strokes in
 * `color`, one soft accent fill, nothing else. Each has ONE idle part (class `pp-idle` plus its own) that moves twice
 * and rests (motion.css); the global reduced-motion rule stills it. Always decorative: the empty state's title says it.
 */
export const ILLUSTRATIONS = ['shelf', 'bag', 'book', 'plate', 'allChecked', 'nothingExpiring'] as const;
export type IllustrationName = typeof ILLUSTRATIONS[number];

interface Props { name: IllustrationName; size?: number; color?: string; accent?: string }

export function Illustration({ name, size = 132, color = 'currentColor', accent = 'currentColor' }: Props) {
  const line = { stroke: color, strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, fill: 'none' };
  const soft = { fill: accent, fillOpacity: 0.16, stroke: 'none' };
  const art: Record<IllustrationName, ReactNode> = {
    // An empty shelf: three empty jars, the middle one sways once or twice.
    shelf: (
      <>
        <path d="M14 74h92" {...line} />
        <rect x="22" y="44" width="18" height="28" rx="4" {...line} /><rect x="25" y="38" width="12" height="6" rx="2" {...soft} />
        <g className="pp-idle pp-idle-sway" style={{ transformOrigin: '60px 72px' }}>
          <rect x="50" y="32" width="20" height="40" rx="4" {...line} /><rect x="54" y="25" width="12" height="7" rx="2" {...soft} />
          <path d="M55 52h10" {...line} strokeOpacity={0.5} />
        </g>
        <rect x="80" y="50" width="16" height="22" rx="4" {...line} /><rect x="83" y="45" width="10" height="5" rx="2" {...soft} />
      </>
    ),
    // A paper shopping bag with a leaf peeking out; the leaf sways.
    bag: (
      <>
        <path d="M36 34h48l-4 44H40z" {...line} /><path d="M36 34h48l-4 44H40z" {...soft} />
        <path d="M48 34v-6a12 12 0 0 1 24 0v6" {...line} />
        <g className="pp-idle pp-idle-sway" style={{ transformOrigin: '66px 34px' }}>
          <path d="M66 34c0-12 8-18 18-18-1 10-7 17-18 18z" {...line} /><path d="M66 34c4-5 8-9 13-12" {...line} strokeOpacity={0.6} />
        </g>
      </>
    ),
    // An open recipe book; the ribbon bookmark sways.
    book: (
      <>
        <path d="M60 30c-10-6-24-7-38-4v44c14-3 28-2 38 4 10-6 24-7 38-4V26c-14-3-28-2-38 4z" {...line} />
        <path d="M60 30v44" {...line} />
        <path d="M30 40h20M30 48h20M30 56h14M70 40h20M70 48h20" {...line} strokeOpacity={0.5} />
        <path d="M70 56h16v10H70z" {...soft} />
        <path className="pp-idle pp-idle-sway" style={{ transformOrigin: '84px 28px' }} d="M84 28v22l-4-4-4 4V28" {...line} />
      </>
    ),
    // A plate with a fork and knife; steam rises over it.
    plate: (
      <>
        <ellipse cx="60" cy="62" rx="30" ry="12" {...line} /><ellipse cx="60" cy="60" rx="18" ry="6" {...soft} />
        <path d="M20 46v26M16 46v8a4 4 0 0 0 8 0v-8M100 46c4 4 4 12 0 16v10" {...line} />
        <path className="pp-idle pp-idle-steam" d="M52 44c-3-3 3-5 0-9M60 42c-3-3 3-5 0-9M68 44c-3-3 3-5 0-9" {...line} />
      </>
    ),
    // A basket of ticked-off shopping; the tick draws itself.
    allChecked: (
      <>
        <path d="M28 46h64l-6 28H34z" {...line} /><path d="M28 46h64l-6 28H34z" {...soft} />
        <path d="M40 46l12-16M80 46L68 30" {...line} />
        <path className="pp-idle pp-idle-tick" d="M47 60l9 8 18-18" {...line} strokeWidth={3} />
      </>
    ),
    // A calendar page with a small sun: nothing is close to its date.
    nothingExpiring: (
      <>
        <rect x="26" y="26" width="56" height="50" rx="6" {...line} /><path d="M26 38h56M38 20v12M70 20v12" {...line} />
        <path d="M34 48h8M48 48h8M34 58h8M48 58h8M34 66h8" {...line} strokeOpacity={0.45} />
        <circle cx="86" cy="60" r="9" {...soft} /><circle cx="86" cy="60" r="9" {...line} />
        <path className="pp-idle pp-idle-spin" style={{ transformOrigin: '86px 60px' }} d="M86 45v-4M86 79v-4M71 60h-4M105 60h-4M75.4 49.4l-2.8-2.8M99.4 73.4l-2.8-2.8M75.4 70.6l-2.8 2.8M99.4 46.6l-2.8 2.8" {...line} />
      </>
    ),
  };
  return (
    <svg width={size} height={Math.round(size * 0.75)} viewBox="0 0 120 90" aria-hidden="true" focusable="false" data-illustration={name} style={{ overflow: 'visible', display: 'block' }}>
      {art[name]}
    </svg>
  );
}

export default Illustration;
