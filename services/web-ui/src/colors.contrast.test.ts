import { describe, it, expect } from 'vitest';
import { getColors, lightColors, darkColors } from './colors';

// WCAG relative luminance on opaque sRGB hex.
function lum(hex: string): number {
  const h = hex.replace('#', '');
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const ratio = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

const TEXT = ['textPrimary', 'textSecondary', 'textTertiary', 'primary', 'success', 'danger', 'warning', 'info', 'expiredText', 'warningText', 'goodText'] as const;

describe.each([['light', false], ['dark', true]] as const)('high contrast (%s)', (_name, isDark) => {
  const c = getColors(isDark, true) as unknown as Record<string, string>;
  it.each(TEXT)('%s is >= 7:1 on card and background', (tok) => {
    expect(ratio(c[tok], c.card)).toBeGreaterThanOrEqual(7);
    expect(ratio(c[tok], c.background)).toBeGreaterThanOrEqual(7);
  });
  it.each(['border', 'borderDark'])('%s is >= 3:1 on card', (tok) => {
    expect(ratio(c[tok], c.card)).toBeGreaterThanOrEqual(3);
  });
});

it('default (non-high-contrast) colours are unchanged', () => {
  expect(getColors(false)).toEqual(lightColors);
  expect(getColors(true)).toEqual(darkColors);
});
