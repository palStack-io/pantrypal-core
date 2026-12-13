import { useState } from 'react';
import { PencilLine, Link2, ChevronLeft } from 'lucide-react';
import { getColors, spacing, borderRadius } from '../../colors';
import { RecipeDraft, emptyDraft } from '../../utils/recipeDraft';
import { ModalShell } from './ModalShell';
import { RecipeEditorModal } from './RecipeEditorModal';
import { UrlRamp } from './ramps/UrlRamp';

type Colors = ReturnType<typeof getColors>;
type Stage = 'pick' | 'url' | 'edit';

/**
 * One door for adding a recipe (ported from pantrypal_premium 6d1214c).
 *
 * Every source is a thin ramp whose only job is to produce a draft; the editor is where the person lands, whichever
 * door they came through. Core has no AI, photo reading or community library, so its doors are "Type it in" and,
 * once the server says `url_import`, "From a link" (catch-up Task 9).
 */
export function AddRecipeFlow({ colors, features, onClose, onSaved }: {
  colors: Colors;
  features?: { recipe_management?: boolean; url_import?: boolean } | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [stage, setStage] = useState<Stage>('pick');
  const [draft, setDraft] = useState<RecipeDraft | null>(null);
  const canCreate = features?.recipe_management !== false;
  const canImportUrl = canCreate && features?.url_import === true;

  const openEditor = (d: RecipeDraft) => { setDraft(d); setStage('edit'); };

  if (stage === 'edit' && draft) {
    return <RecipeEditorModal colors={colors} draft={draft} onClose={onClose} onSaved={() => onSaved()} />;
  }

  if (stage === 'url') {
    return (
      <ModalShell colors={colors} onClose={onClose} title="From a link"
        headerAccessory={
          <button type="button" onClick={() => setStage('pick')}
            style={{ display: 'flex', alignItems: 'center', gap: '2px', background: 'none', border: 'none', padding: 0, minHeight: 32, cursor: 'pointer', fontSize: '12px', fontWeight: 600, color: colors.primary, fontFamily: 'inherit' }}>
            <ChevronLeft size={13} aria-hidden="true" /> All options
          </button>
        }>
        <UrlRamp colors={colors} onDraft={openEditor} />
      </ModalShell>
    );
  }

  const sources = [
    ...(canCreate ? [{
      key: 'manual',
      icon: <PencilLine size={20} aria-hidden="true" />,
      title: "Type it in",
      sub: "Write it out, or paste a list you already have",
      onSelect: () => openEditor(emptyDraft('manual')),
    }] : []),
    ...(canImportUrl ? [{
      key: 'url',
      icon: <Link2 size={20} aria-hidden="true" />,
      title: "From a link",
      sub: "Pull a recipe off a cooking site",
      onSelect: () => setStage('url'),
    }] : []),
  ];

  return (
    <ModalShell colors={colors} onClose={onClose} title="Add a recipe" subtitle="However you've got it, you'll get to check it before it saves.">
      {sources.length === 0 && (
        <p style={{ margin: 0, fontSize: '14px', color: colors.textSecondary, lineHeight: 1.6 }}>
          This server has adding recipes switched off.
        </p>
      )}
      <div style={{ display: 'flex', flexDirection: 'column', gap: spacing.sm }}>
        {sources.map(s => (
          <button key={s.key} type="button" onClick={s.onSelect}
            style={{
              display: 'flex', alignItems: 'center', gap: spacing.md, width: '100%', minHeight: 56,
              padding: spacing.md, borderRadius: borderRadius.xl,
              border: `1.5px solid ${colors.border}`, background: colors.background,
              cursor: 'pointer', textAlign: 'left', fontFamily: 'inherit',
            }}>
            <span style={{ color: colors.primary, display: 'flex', flexShrink: 0 }}>{s.icon}</span>
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{ display: 'block', fontWeight: 600, fontSize: '15px', color: colors.textPrimary }}>{s.title}</span>
              <span style={{ display: 'block', fontSize: '12px', color: colors.textSecondary, marginTop: '2px' }}>{s.sub}</span>
            </span>
          </button>
        ))}
      </div>
    </ModalShell>
  );
}
