import { render, screen } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useNavigate } from 'react-router-dom';
import { useEffect, useRef } from 'react';
import { describe, it, expect } from 'vitest';
import { RouteFade, sectionOf } from './RouteFade';

describe('RouteFade', () => {
  it('keys by the first path segment', () => {
    expect(sectionOf('/recipes/42')).toBe('recipes');
    expect(sectionOf('/recipes')).toBe('recipes');
    expect(sectionOf('/')).toBe('');
  });

  it('wraps the page in the fade-in class', () => {
    render(<MemoryRouter initialEntries={['/inventory']}><RouteFade><p>page</p></RouteFade></MemoryRouter>);
    expect(screen.getByText('page').parentElement).toHaveClass('pp-page-in');
  });

  it('does not remount a page when only the id inside its section changes', () => {
    let mounts = 0;
    function Page() { const m = useRef(false); if (!m.current) { m.current = true; mounts++; } return <p>recipes</p>; }
    function Go() { const nav = useNavigate(); useEffect(() => { nav('/recipes/7'); }, [nav]); return null; }
    render(
      <MemoryRouter initialEntries={['/recipes']}>
        <RouteFade><Routes><Route path="/recipes/*" element={<><Page /><Go /></>} /></Routes></RouteFade>
      </MemoryRouter>,
    );
    expect(mounts).toBe(1);
  });
});
