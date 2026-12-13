/**
 * A location or category mark as a line icon (house design standard 2026-11-16: no emoji as UI icons).
 *
 * Locations and categories keep their stored `emoji` (households pick one in Settings, and the mobile app reads the
 * same field), so the mapping happens where it is DRAWN. Every emoji in `defaults.ts` and the common picks in the
 * picker have an entry; an emoji a household chose that has none is drawn as chosen, so nothing disappears.
 */
import type { CSSProperties } from 'react';
import type { LucideIcon } from 'lucide-react';
import {
  Apple, Archive, Baby, Beef, Cake, Candy, Car, Carrot, ChefHat, Cherry, Coffee, Cookie, Croissant, CupSoda, Droplets,
  Egg, Fish, Flame, Globe, Grape, House, IceCreamCone, Leaf, MapPin, Milk, Package, PawPrint, Pill, Pizza,
  Popcorn, Refrigerator, Salad, Sandwich, Snowflake, Soup, SprayCan, Tag, Utensils, Warehouse, Wheat, Wine,
} from 'lucide-react';

const strip = (s: string) => s.replace(/️/g, '').trim();

const MAP: Record<string, LucideIcon> = {
  '🏚': Warehouse, '🍳': ChefHat, '❄': Refrigerator, '🧊': Snowflake, '🚗': Car, '🏠': House, '🏡': House,
  '🏪': Warehouse, '📍': MapPin, '🥦': Carrot, '🥕': Carrot, '🥬': Leaf, '🥗': Salad, '🍎': Apple, '🍏': Apple,
  '🍋': Apple, '🍌': Apple, '🍇': Grape, '🍒': Cherry, '🥛': Milk, '🧀': Milk, '🥚': Egg, '🥩': Beef, '🍗': Beef,
  '🐟': Fish, '🦐': Fish, '🦞': Fish, '🦀': Fish, '🍞': Croissant, '🥐': Croissant, '🥣': Soup, '🍿': Popcorn,
  '🥤': CupSoda, '☕': Coffee, '🍵': Coffee, '🍷': Wine, '🍺': Wine, '🧂': Utensils, '🧁': Cake, '🍰': Cake,
  '🍪': Cookie, '🍬': Candy, '🍫': Candy, '🍦': IceCreamCone, '🍝': Wheat, '🌾': Wheat, '🍚': Wheat, '🥫': Archive,
  '🫙': Droplets, '🌶': Flame, '🥪': Sandwich, '🍕': Pizza, '🌍': Globe, '🧼': SprayCan, '🧴': Droplets,
  '💊': Pill, '🍼': Baby, '🐾': PawPrint, '📦': Package, '🏷': Tag, '🍲': Soup,
  // 2026-11-29 (polish audit #8): the demo's Counter location is 🍽 and drew as a raw emoji in the sidebar.
  '🍽': Utensils, '🥄': Utensils, '🍴': Utensils, '🧺': Archive, '🗄': Archive, '🚪': House, '🛒': Package,
};

export function glyphFor(emoji: string | null | undefined): LucideIcon | null {
  if (!emoji) return null;
  const v = strip(emoji);
  return MAP[v] ?? MAP[[...v][0] ?? ''] ?? null;
}

export default function Glyph({ emoji, size = 16, style }: { emoji: string | null | undefined; size?: number; style?: CSSProperties }) {
  const Icon = glyphFor(emoji);
  if (Icon) return <Icon size={size} strokeWidth={1.75} aria-hidden="true" style={{ flexShrink: 0, ...style }} />;
  return emoji ? <span aria-hidden="true" style={style}>{emoji}</span> : null;
}
