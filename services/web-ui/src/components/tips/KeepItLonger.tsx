import { useEffect, useState } from 'react';
import { Leaf } from 'lucide-react';
import { getItemTips, type ItemTips, type Span } from '../../api';
import { rangeText } from '../items/dateEstimateText';
import { tipText } from './tipText';
import './tips.css';

type Place = 'pantry' | 'fridge' | 'freezer';
const PLACES: Place[] = ['pantry', 'fridge', 'freezer'];

const longest = (s: Record<Place, Span>): Place | null => {
  let best: Place | null = null;
  let most = 0;
  for (const p of PLACES) {
    const v = s[p];
    if (Array.isArray(v) && v[1] > most) { most = v[1]; best = p; }
  }
  return best;
};

/**
 * Keep it longer (2026-12-08: board 1 of the tips mock-ups). On the item page: how long this food keeps in each
 * place (USDA FoodKeeper, the longest highlighted), up to three tips for it, then the sources. Nothing at all when we
 * have neither a confident FoodKeeper match nor a tip: a wrong tip is worse than none.
 */
export default function KeepItLonger({ itemId }: { itemId: number | string }) {
  const [data, setData] = useState<ItemTips | null>(null);

  useEffect(() => {
    let live = true;
    setData(null);
    getItemTips(itemId).then((d) => { if (live) setData(d); }).catch(() => { /* no tips is fine */ });
    return () => { live = false; };
  }, [itemId]);

  if (!data) return null;
  const spans = data.storage && PLACES.filter((p) => data.storage![p] != null);
  if (!data.tips.length && !spans?.length) return null;
  const best = data.storage ? longest(data.storage) : null;

  const spanText = (s: Span): string =>
    s === 'no' ? "Not recommended" : s === 'package' ? "See the package" : Array.isArray(s) ? rangeText(s) : '';

  const sources = new Map<string, string>();
  if (data.source && spans?.length) sources.set(data.source, 'https://www.foodsafety.gov/keep-food-safe/foodkeeper-app');
  data.tips.forEach((tip) => { if (!sources.has(tip.source.name)) sources.set(tip.source.name, tip.source.url); });

  return (
    <section className="pp-keep" aria-labelledby={`pp-keep-${itemId}`} data-testid="keep-it-longer">
      <h3 id={`pp-keep-${itemId}`} className="pp-keep-head"><Leaf size={18} aria-hidden="true" /> Keep it longer</h3>
      {!!spans?.length && (
        <ul className="pp-keep-spans">
          {spans.map((p) => (
            <li key={p} className={p === best ? 'is-best' : undefined}>
              <span className="pp-keep-where">{(({"freezer": "Freezer", "fridge": "Fridge", "pantry": "Cupboard"}) as Record<string, string>)[String(p)] ?? ''}</span>
              <span className="pp-keep-time">{spanText(data.storage![p])}</span>
            </li>
          ))}
        </ul>
      )}
      {!!data.tips.length && (
        <ol className="pp-keep-tips">
          {data.tips.map((tip) => {
            const { title, body } = tipText(tip);
            return <li key={tip.id}><strong>{title}.</strong> {body}</li>;
          })}
        </ol>
      )}
      <p className="pp-keep-src">
        {"From"}{' '}
        {[...sources].map(([name, url], i) => (
          <span key={name}>{i > 0 && ', '}<a href={url} target="_blank" rel="noopener noreferrer">{name}</a></span>
        ))}
      </p>
    </section>
  );
}
