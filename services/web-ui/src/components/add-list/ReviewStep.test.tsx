import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import ReviewStep from './ReviewStep';
import { ThemeProvider } from '../../context/ThemeContext';
import { PreferencesProvider } from '../../preferences/PreferencesContext';
import { getColors } from '../../colors';
import type { ReviewItem } from './types';

const base = { colors: getColors(false, false), isDark: false, borderColor: '#ddd', inputStyle: {},
  selectStyle: {}, wrongItemsChecked: false, setWrongItemsChecked: () => {} };

const line = (p: Partial<ReviewItem>): ReviewItem => ({ name: 'Eggs', brand: null, category: 'Dairy', quantity: 1,
  expiry_date: null, duplicate_of: null, action: 'add', deleted: false, ...p });

describe('the review list says where every guess came from (research wave 5)', () => {
  it('an estimated date reads "about" with its source; an estimated price is a hint with its unit', () => {
    const items = [line({ expiry_date: '2026-11-20', date_source: 'estimate', location: 'Refrigerator',
      estimate: { price: { cents: 227, unit: 'dozen', source: 'yours', as_of: '2026-09' },
                  date: { expiry_date: '2026-11-20', source: 'foodkeeper', rough: false, foodkeeper_id: 21 } } })];
    render(<PreferencesProvider><ThemeProvider><ReviewStep {...base} items={items} visibleItems={items} updateItem={() => {}} /></ThemeProvider></PreferencesProvider>);
    expect(screen.getByText(/about, from the USDA guide/)).toBeInTheDocument();
    expect(screen.getByText(/about \$2\.27 a dozen, your last price/)).toBeInTheDocument();
    expect(screen.getByText(/These are our best guesses/)).toBeInTheDocument();
  });

  it('a rough date says so, and no date at all asks for one', () => {
    const items = [line({ expiry_date: '2026-10-30', date_source: 'estimate',
      estimate: { price: null, date: { expiry_date: '2026-10-30', source: 'category', rough: true, foodkeeper_id: null } } }),
      line({ name: 'Zorbo' })];
    render(<PreferencesProvider><ThemeProvider><ReviewStep {...base} items={items} visibleItems={items} updateItem={() => {}} /></ThemeProvider></PreferencesProvider>);
    expect(screen.getByText(/rough guess for this kind of food/)).toBeInTheDocument();
    expect(screen.getByText('No date yet: add one?')).toBeInTheDocument();
  });

  it('changing a date makes it yours, and the place can be changed', () => {
    const update = vi.fn();
    const items = [line({ expiry_date: '2026-11-20', date_source: 'estimate', foodkeeper_id: 21, location: 'Refrigerator',
      estimate: { price: null, date: { expiry_date: '2026-11-20', source: 'foodkeeper', rough: false, foodkeeper_id: 21 } } })];
    render(<PreferencesProvider><ThemeProvider><ReviewStep {...base} items={items} visibleItems={items} updateItem={update} /></ThemeProvider></PreferencesProvider>);
    fireEvent.change(screen.getByLabelText('Expires: Eggs'), { target: { value: '2026-11-01' } });
    expect(update).toHaveBeenCalledWith(0, { expiry_date: '2026-11-01', date_source: 'typed', foodkeeper_id: null });
    // the line's date is still the estimate here (the mock does not apply the change), so a new place clears it
    fireEvent.change(screen.getByLabelText('Where it goes: Eggs'), { target: { value: 'Freezer' } });
    expect(update).toHaveBeenCalledWith(0, { location: 'Freezer', expiry_date: null, date_source: null, foodkeeper_id: null });
  });
});

describe('changing the place of an estimated date (review finding)', () => {
  it('clears an estimated date so a freezer time never travels to the fridge; a typed date stays', () => {
    const update = vi.fn();
    const items = [line({ expiry_date: '2027-03-01', date_source: 'estimate', location: 'Freezer',
      estimate: { price: null, date: { expiry_date: '2027-03-01', source: 'foodkeeper', rough: false, foodkeeper_id: 9 } } }),
      line({ name: 'Bread', expiry_date: '2026-10-30', date_source: 'typed', location: 'Pantry' })];
    render(<PreferencesProvider><ThemeProvider><ReviewStep {...base} items={items} visibleItems={items} updateItem={update} /></ThemeProvider></PreferencesProvider>);
    fireEvent.change(screen.getByLabelText('Where it goes: Eggs'), { target: { value: 'Refrigerator' } });
    expect(update).toHaveBeenCalledWith(0, { location: 'Refrigerator', expiry_date: null, date_source: null, foodkeeper_id: null });
    fireEvent.change(screen.getByLabelText('Where it goes: Bread'), { target: { value: 'Refrigerator' } });
    expect(update).toHaveBeenCalledWith(1, { location: 'Refrigerator' });
  });
});
