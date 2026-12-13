import { useCallback, useState, type CSSProperties, type ReactNode } from 'react';

/**
 * A picture that fades in once it has arrived (polish wave 2, M4), 200 ms, instead of popping in line by line. A picture
 * already in the cache is visible at once; one that fails shows `fallback`. The page's reduced-motion rule removes the
 * fade (the change is instant).
 */
export function RevealImage({ src, alt, style, className, fallback = null, onFail, ...rest }: {
  src: string; alt: string; style?: CSSProperties; className?: string; fallback?: ReactNode; onFail?: () => void;
} & Omit<React.ImgHTMLAttributes<HTMLImageElement>, 'src' | 'alt' | 'style' | 'className' | 'onLoad' | 'onError'>) {
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const ref = useCallback((img: HTMLImageElement | null) => {
    if (img && img.complete && img.naturalWidth > 0) setLoaded(true);
  }, []);
  if (failed) return <>{fallback}</>;
  return (
    <img
      ref={ref}
      src={src}
      alt={alt}
      className={className}
      onLoad={() => setLoaded(true)}
      onError={() => { setFailed(true); onFail?.(); }}
      style={{ ...style, opacity: loaded ? 1 : 0, transition: 'opacity 200ms var(--ease-out)' }}
      {...rest}
    />
  );
}

export default RevealImage;
