import { render, fireEvent } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { RevealImage } from './RevealImage';

describe('RevealImage', () => {
  it('starts hidden and fades in once loaded', () => {
    const { container } = render(<RevealImage src="/p.webp" alt="" />);
    const img = container.querySelector('img')!;
    expect(img.style.opacity).toBe('0');
    fireEvent.load(img);
    expect(img.style.opacity).toBe('1');
  });

  it('shows the fallback when the picture fails', () => {
    const { container, getByText } = render(<RevealImage src="/missing.webp" alt="" fallback={<span>tile</span>} />);
    fireEvent.error(container.querySelector('img')!);
    expect(getByText('tile')).toBeInTheDocument();
    expect(container.querySelector('img')).toBeNull();
  });

  it('an already-cached picture is visible at once', () => {
    Object.defineProperty(HTMLImageElement.prototype, 'complete', { configurable: true, get: () => true });
    Object.defineProperty(HTMLImageElement.prototype, 'naturalWidth', { configurable: true, get: () => 10 });
    const { container } = render(<RevealImage src="/cached.webp" alt="" />);
    expect(container.querySelector('img')!.style.opacity).toBe('1');
    delete (HTMLImageElement.prototype as unknown as Record<string, unknown>).complete;
    delete (HTMLImageElement.prototype as unknown as Record<string, unknown>).naturalWidth;
  });
});
