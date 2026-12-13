// Ported from pantrypal_premium 6d1214c: services/web-ui/src/components/onboarding/tourSteps.ts, without the language
// step, and with Core's own copy where hosted's describes hosted-only features. The dietary step came back with the
// meal planner (catch-up Task 12), which uses what it asks.

export interface TourStep {
  zoneId: string;
  place: 'right' | 'left' | 'above' | 'below';
  arrow: 'left' | 'right' | 'top' | 'bottom';
  /** English copy (Core has no translations). */
  label: string;
  title: string;
  body: string;
  /** A step with no target: centred, no spotlight. */
  centered?: boolean;
  /** Renders the allergies-and-diet picker inside the tooltip. */
  ask?: 'diet';
}

/**
 * *** THE PHONE TOUR POINTED AT A CLOSED DRAWER. ***
 *
 * Measured 2026-09-20, the first time anything had looked at this: at 390px
 * four of the five steps highlighted elements inside the off-canvas sidebar,
 * which sits at `left: -280px`. Their spotlight resolved to `left: -272` --
 * entirely off-screen. A new signup on a phone got four consecutive screens of
 * uniformly dimmed nothing, with copy reading "Filter by location, category,
 * or expiry status from the sidebar below" and an arrow pointing off the left
 * edge at a sidebar that is not there.
 *
 * Nothing caught it because the walkthrough harness sets `pantrypal_tour_done`
 * in suppressKeys, so every automated pass has actively hidden the tour.
 *
 * The fix is not to reposition the highlight -- the four nav destinations
 * genuinely are behind one button on a phone. So on a narrow viewport those
 * four steps collapse into one that points at the button you actually press.
 */
export const MOBILE_TOUR_BREAKPOINT = 768;

const MOBILE_NAV_STEP: TourStep = {
  zoneId: 'tour-mobile-menu',
  place: 'below',
  arrow: 'top',
  label: "Getting around",
  title: "Your pantry lives in here",
  body: "Items, shopping list, insights and recipes are all behind this button — along with filters for location, category and what is about to expire.",
};

/** The steps for a given viewport width. */
export function stepsForWidth(width: number): TourStep[] {
  if (width >= MOBILE_TOUR_BREAKPOINT) return tourSteps;
  const addItem = tourSteps.find(t => t.zoneId === 'tour-add-item')!;
  const diet = tourSteps.find(t => t.ask === 'diet')!;
  return [MOBILE_NAV_STEP, addItem, { ...diet, zoneId: 'tour-mobile-menu', place: 'below', arrow: 'top' }];
}

export const tourSteps: TourStep[] = [
  {
    zoneId: 'tour-nav-inventory',
    place: 'right',
    arrow: 'left',
    label: "Your pantry",
    title: "Everything in one place",
    body: "Every tracked item, with the ones about to go off pushed to the front. Filter by location, category or expiry from the list below.",
  },
  {
    zoneId: 'tour-add-item',
    place: 'above',
    arrow: 'bottom',
    label: "Adding things",
    title: "Add what you buy",
    body: "Scan or type a barcode and the product fills itself in, or add an item by hand. Give it a date and it joins the expiry list.",
  },
  {
    zoneId: 'tour-nav-recipes',
    place: 'right',
    arrow: 'left',
    label: "Recipes",
    title: "Cook what you have",
    body: "Type in your own, pull one from a link, or bring them in from Mealie or Tandoor. See which you can make now and which use what is about to expire.",
  },
  {
    zoneId: 'tour-nav-recipes',
    place: 'right',
    arrow: 'left',
    label: "Allergies and diet",
    title: "Anything to avoid?",
    body: "Meal plan ideas leave out recipes with anyone's allergen in your household. Tap any that apply; you can change them in Settings, Meal planning.",
    ask: 'diet',
  },
  {
    zoneId: 'tour-nav-shopping',
    place: 'right',
    arrow: 'left',
    label: "Shopping list",
    title: "Stay stocked",
    body: "Move low-stock items over with one tap, tick them off as you shop, and what you bought lands back in the pantry.",
  },
  {
    zoneId: 'tour-nav-insights',
    place: 'right',
    arrow: 'left',
    label: "Insights",
    title: "Know your habits",
    body: "What you buy most, what is worth using soon, and how much of the pantry is still fresh.",
  },
];
