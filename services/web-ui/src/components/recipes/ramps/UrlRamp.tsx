import { useState } from 'react';
import { getColors, spacing, borderRadius } from '../../../colors';
import { importRecipeFromUrl } from '../../../api';
import { RecipeDraft, draftFromApi } from '../../../utils/recipeDraft';
import { inputStyle, btnPrimary, errorText } from '../ModalShell';
import { apiErrorMessage } from '../../../utils/apiError';

/**
 * URL ramp: fetch a page, hand back a draft (ported from pantrypal_premium 6d1214c; Core reads the page itself, no AI).
 *
 * It no longer previews or saves — the editor does both. What used to be a
 * read-only summary card ("12 ingredients · 6 steps") followed by a blind Save
 * is now an editable draft, so a scraper that mangles one line is fixable
 * instead of being a reason to start over.
 */
export function UrlRamp({ colors, onDraft }: {
  colors: ReturnType<typeof getColors>;
  onDraft: (draft: RecipeDraft) => void;
}) {
  const [url, setUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleFetch = async () => {
    if (!url.trim()) return;
    setLoading(true); setError(null);
    try {
      const res = await importRecipeFromUrl(url.trim());
      const raw = (res as any).draft || res;
      // The page's own link when it gave one, else the typed one; the saved link holds 500 characters.
      const typed = url.trim();
      onDraft(draftFromApi({ ...raw, source_url: raw.source_url ?? (typed.length <= 500 ? typed : undefined) }, 'url_import'));
    } catch (e: any) {
      setError(apiErrorMessage(e, "We couldn't import a recipe from that link. Mind checking it and trying again?"));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div>
      <div style={{ display: 'flex', gap: spacing.sm }}>
        <input
          autoFocus
          style={{ ...inputStyle(colors), flex: 1 }}
          placeholder="https://…"
          value={url}
          onChange={e => setUrl(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && handleFetch()}
          aria-label="Recipe URL"
        />
        <button type="button" onClick={handleFetch} disabled={loading || !url.trim()} style={btnPrimary(colors, loading || !url.trim())}>
          {loading ? "Fetching…" : "Fetch"}
        </button>
      </div>
      <p style={{ margin: `${spacing.sm} 0 0`, fontSize: '12px', color: colors.textTertiary, lineHeight: 1.5 }}>
        Works with most recipe sites. A page with no recipe on it, like a video post, can be added by hand instead. You'll get to check everything before it saves.
      </p>
      {error && (
        <div role="alert" style={{ marginTop: spacing.md, padding: spacing.md, background: colors.expiredBg, borderRadius: borderRadius.md }}>
          <p style={{ ...errorText(colors), margin: 0 }}>{error}</p>
        </div>
      )}
    </div>
  );
}
