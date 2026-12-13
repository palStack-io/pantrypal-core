import { useEffect, useState } from 'react';
import { getColors, spacing, borderRadius, typography } from '../../colors';
import { useTheme } from '../../context/ThemeContext';
import { estimateLines } from '../../api';
import type { LineEstimate } from '../../types';

/**
 * The "about" price for a single item being added: what you paid last time, with the line asking to fix it if it is
 * off. (Core has no shared prices and no US averages.)
 * A hint only: it never fills a price in. The date has its own hint (`DateEstimateHint`, wave 4).
 */
export default function PriceEstimateHint({ name, category }: { name: string; category: string }) {
  const { isDark, highContrast } = useTheme();
  const colors = getColors(isDark, highContrast);
  const [price, setPrice] = useState<LineEstimate['price']>(null);

  useEffect(() => {
    const n = name.trim();
    if (n.length < 2) { setPrice(null); return; }
    let live = true;
    const timer = setTimeout(() => {
      estimateLines([{ name: n, category: category || undefined }])
        .then((r) => { if (live) setPrice(r.lines[0]?.price ?? null); })
        .catch(() => { if (live) setPrice(null); });
    }, 400);
    return () => { live = false; clearTimeout(timer); };
  }, [name, category]);

  if (!price) return null;
  const money = `$${(price.cents / 100).toFixed(2)}`;
  const amount = price.unit
    ? `${money} a ${(({"dozen": "dozen", "gallon": "gallon", "lb": "lb"}) as Record<string, string>)[String(price.unit)] ?? ''}`
    : money;
  return (
    <div data-testid="price-estimate" style={{ marginTop: spacing.sm, padding: '10px 12px', borderRadius: borderRadius.md,
      background: colors.accentBg, fontSize: typography.size.sm, color: colors.textSecondary, lineHeight: 1.5 }}>
      <div>{`about ${amount}, ${(({"receipt": "from the list", "yours": "your last price"}) as Record<string, string>)[String(price.source)] ?? ''}`}</div>
      <div>These are our best guesses. Fix anything that's off.</div>
    </div>
  );
}
