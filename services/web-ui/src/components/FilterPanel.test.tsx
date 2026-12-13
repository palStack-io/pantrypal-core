import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FilterPanel } from './FilterPanel';
import { ThemeProvider } from '../context/ThemeContext';

// jsdom has no layout, so say whether the "phone" query matches.
function setPhone(isPhone: boolean) {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: isPhone ? query.includes('max-width: 600px') : query.includes('min-width: 1180px'),
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })) as unknown as typeof window.matchMedia;
}

function renderPanel(props: Partial<Parameters<typeof FilterPanel>[0]> = {}) {
  return render(
    <ThemeProvider>
      <FilterPanel
        filters={{ expiryStatus: 'all' }}
        onFilterChange={vi.fn()}
        locations={['Pantry']}
        categories={['Produce']}
        {...props}
      />
    </ThemeProvider>,
  );
}

afterEach(() => vi.restoreAllMocks());

describe('FilterPanel on a phone', () => {
  it('shows search and a More filters button, with the dropdowns folded away', () => {
    setPhone(true);
    renderPanel();
    expect(screen.getByRole('textbox', { name: /search items/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /more filters/i })).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByLabelText(/filter by location/i)).not.toBeInTheDocument();
  });

  it('opens the dropdowns on tap', async () => {
    setPhone(true);
    renderPanel();
    await userEvent.click(screen.getByRole('button', { name: /more filters/i }));
    expect(screen.getByLabelText(/filter by location/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /fewer filters/i })).toHaveAttribute('aria-expanded', 'true');
  });

  it('keeps the dropdowns open when one of them is already narrowing the list', () => {
    setPhone(true);
    renderPanel({ filters: { expiryStatus: 'all', location: 'Pantry' } });
    expect(screen.getByLabelText(/filter by location/i)).toBeInTheDocument();
  });
});

describe('FilterPanel on a wide screen', () => {
  it('shows every control and no toggle', () => {
    setPhone(false);
    renderPanel();
    expect(screen.getByLabelText(/filter by location/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /more filters/i })).not.toBeInTheDocument();
  });

  it('keeps search, the three filters and the page controls on ONE row (Harun 2026-12-08)', () => {
    setPhone(false);
    const { container } = renderPanel({ trailing: <button type="button">Grid</button> });
    const panel = container.querySelector('[role="search"]')!;
    expect(panel.contains(screen.getByRole('textbox', { name: /search/i }))).toBe(true);
    expect(panel.querySelector('#inventory-filter-selects')!.parentElement).toBe(panel);
    expect(panel.querySelectorAll('select')).toHaveLength(3);
    expect(panel.lastElementChild).toBe(screen.getByTestId('filter-trailing'));
    expect((panel as HTMLElement).style.flexDirection).not.toBe('column');
    expect((panel as HTMLElement).style.flexWrap).toBe('nowrap');
  });

  it('renders no slot without page controls', () => {
    setPhone(false);
    renderPanel();
    expect(screen.queryByTestId('filter-trailing')).not.toBeInTheDocument();
  });
});
