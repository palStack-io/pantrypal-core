import { useState, useRef, useEffect } from 'react';
import { X, ChevronDown, ChevronUp, ClipboardPaste, AlertTriangle, Camera } from 'lucide-react';
import { getColors, spacing, borderRadius } from '../../colors';
import { createRecipe, uploadRecipeImage } from '../../api';
import {
  RecipeDraft, DraftIngredient, DIFFICULTIES,
  emptyIngredient, validateDraft, isUncertain,
  parseIngredientBlock, parseStepBlock, draftToCreatePayload,
} from '../../utils/recipeDraft';
import {
  ModalShell, inputStyle, inputUncertain, btnPrimary, btnGhost, btnAddRow,
  chip, sectionTitle, fieldLabel, errorText,
} from './ModalShell';
import Checkbox from '../Checkbox';
import { apiErrorMessage } from '../../utils/apiError';
import { useToast } from '../Toast';

type Colors = ReturnType<typeof getColors>;

// Core makes drafts two ways; the draft type keeps hosted's other values so the shape is shared.
const SOURCE_LABEL: Partial<Record<RecipeDraft['source'], string>> = {
  manual: 'Typed by hand',
  url_import: 'From a link',
};

/**
 * The one recipe editor (ported from pantrypal_premium 6d1214c). Every ramp ends here: in Core, typed by hand or
 * from a link.
 *
 * Replaces CreateRecipeModal's three-tab form. Tabs hid two thirds of the
 * recipe behind a click and made "is this finished?" unanswerable without
 * visiting all of them; this is one scroll with the save action pinned.
 */
// Draft field key, not UI copy.
const NAME_FIELD = 'name';

export function RecipeEditorModal({ colors, draft: initialDraft, onClose, onSaved }: {
  colors: Colors;
  draft: RecipeDraft;
  onClose: () => void;
  onSaved: (recipeId: string | null, draft: RecipeDraft) => void;
}) {
  const toast = useToast();
  const [draft, setDraft] = useState<RecipeDraft>(initialDraft);
  const [showDetails, setShowDetails] = useState(false);
  const [pasteTarget, setPasteTarget] = useState<'ingredients' | 'steps' | null>(null);
  const [pasteText, setPasteText] = useState('');
  const [expandedRows, setExpandedRows] = useState<Set<number>>(new Set());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const ingredientsRef = useRef<HTMLDivElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);

  // Photos only exist server-side once a recipe has an id, so the picked file
  // is held here — not on the draft — until save succeeds.
  const imagePreview = !!imageFile;

  const pickImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    if (file) setImageFile(file);
    e.target.value = '';
  };

  const { valid, errors, warnings } = validateDraft(draft);
  const flaggedCount = draft.uncertainFields.length;

  // A photo extraction is likeliest to be wrong in the ingredient quantities, so
  // open where the work is rather than at the (usually correct) title.
  useEffect(() => {
    if (draft.source === 'photo' && flaggedCount > 0) {
      ingredientsRef.current?.scrollIntoView({ block: 'start' });
    }
    // Only on mount — re-scrolling as the user edits would fight them.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const set = <K extends keyof RecipeDraft>(key: K, value: RecipeDraft[K]) =>
    setDraft(d => ({ ...d, [key]: value }));

  const updateIng = (i: number, field: keyof DraftIngredient, value: string | boolean) =>
    setDraft(d => ({
      ...d,
      ingredients: d.ingredients.map((ing, idx) => idx === i ? { ...ing, [field]: value } : ing),
    }));

  const removeIng = (i: number) =>
    setDraft(d => ({
      ...d,
      ingredients: d.ingredients.length > 1 ? d.ingredients.filter((_, idx) => idx !== i) : [emptyIngredient()],
    }));

  const moveStep = (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= draft.instructions.length) return;
    setDraft(d => {
      const next = [...d.instructions];
      [next[i], next[j]] = [next[j], next[i]];
      return { ...d, instructions: next };
    });
  };

  const applyPaste = () => {
    if (pasteTarget === 'ingredients') {
      const rows = parseIngredientBlock(pasteText);
      if (rows.length) {
        setDraft(d => ({
          ...d,
          // Drop the trailing blank starter row so pasting into a fresh recipe
          // doesn't leave an empty line above the results.
          ingredients: [...d.ingredients.filter(i => i.item.trim()), ...rows],
        }));
      }
    } else if (pasteTarget === 'steps') {
      const steps = parseStepBlock(pasteText);
      if (steps.length) {
        setDraft(d => ({ ...d, instructions: [...d.instructions.filter(s => s.trim()), ...steps] }));
      }
    }
    setPasteText('');
    setPasteTarget(null);
  };

  const handleSave = async () => {
    if (!valid) return;
    setSaving(true); setError(null);
    try {
      const saved = await createRecipe(draftToCreatePayload(draft));
      const recipeId = (saved as any)?.id ?? null;
      if (recipeId && imageFile) {
        // Non-critical: the recipe is already saved, so a failed photo upload
        // must not block finishing the flow.
        try { await uploadRecipeImage(recipeId, imageFile); }
        catch { toast?.warning?.("The recipe is saved, but its photo didn't upload."); }
      }
      onSaved(recipeId, draft);
    } catch (e: any) {
      setError(apiErrorMessage(e, "We couldn't save that recipe. Mind trying again?"));
    } finally {
      setSaving(false);
    }
  };

  const toggleRow = (i: number) =>
    setExpandedRows(prev => {
      const next = new Set(prev);
      next.has(i) ? next.delete(i) : next.add(i);
      return next;
    });

  return (
    <ModalShell
      colors={colors}
      onClose={onClose}
      maxWidth="640px"
      title={draft.name.trim() || "New recipe"}
      headerAccessory={
        <div style={{ display: 'flex', gap: spacing.xs, flexWrap: 'wrap' }}>
          <span style={chip(colors, draft.source === 'manual' ? 'neutral' : 'accent')}>
            {draft.siteName.trim()
              ? `${SOURCE_LABEL[draft.source] ?? 'Your recipe'} · ${draft.siteName.trim()}`
              : SOURCE_LABEL[draft.source] ?? 'Your recipe'}
          </span>
          {flaggedCount > 0 && (
            <span style={chip(colors, 'warning')}>
              <AlertTriangle size={11} /> {((flaggedCount) === 1 ? `${flaggedCount} to check` : `${flaggedCount} to check`)}
            </span>
          )}
        </div>
      }
      footer={
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: spacing.md }}>
          <span style={{ fontSize: '12px', color: colors.textSecondary }}>
            {warnings.length > 0 ? warnings.join(' ') : "Ready to save."}
          </span>
          <div style={{ display: 'flex', gap: spacing.sm }}>
            <button onClick={onClose} style={btnGhost(colors)}>Cancel</button>
            <button onClick={handleSave} disabled={!valid || saving} style={btnPrimary(colors, !valid || saving)}>
              {saving ? "Saving…" : "Save recipe"}
            </button>
          </div>
        </div>
      }
    >
      {/* ── Name ─────────────────────────────────────────────────────────── */}
      <div style={{ marginBottom: spacing.xl }}>
        <label style={fieldLabel(colors)} htmlFor="recipe-name">Recipe name</label>
        <input
          id="recipe-name"
          autoFocus={draft.source === 'manual'}
          style={{
            ...(isUncertain(draft, NAME_FIELD) ? inputUncertain(colors) : inputStyle(colors)),
            fontSize: '16px', fontWeight: 600,
          }}
          placeholder="What are you making?"
          value={draft.name}
          onChange={e => set('name', e.target.value)}
          aria-invalid={!!errors.name}
          aria-describedby={isUncertain(draft, NAME_FIELD) ? 'name-uncertain' : undefined}
        />
        {isUncertain(draft, NAME_FIELD) && (
          <p id="name-uncertain" style={{ ...errorText(colors), color: colors.warningText }}>
            We couldn’t read this clearly. Mind checking it?
          </p>
        )}
      </div>

      {/* ── Photo ────────────────────────────────────────────────────────── */}
      <div style={{ marginBottom: spacing.xl, display: 'flex', alignItems: 'center', gap: spacing.md }}>
        <input
          ref={imageInputRef}
          type="file"
          accept="image/*"
          onChange={pickImage}
          style={{ display: 'none' }}
        />
        {imageFile ? (
          // Drawn on a canvas from the picked file: no URL from the page goes into an src attribute.
          <PhotoPreview file={imageFile} size={72} style={{ borderRadius: borderRadius.lg, border: `1px solid ${colors.border}` }} />
        ) : (
          <button
            onClick={() => imageInputRef.current?.click()}
            style={{
              width: '72px', height: '72px', borderRadius: borderRadius.lg, flexShrink: 0,
              border: `1px dashed ${colors.border}`, background: colors.background,
              display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', color: colors.textTertiary,
            }}
            aria-label="Add a photo"
          >
            <Camera size={22} />
          </button>
        )}
        <div>
          <button
            onClick={() => imageInputRef.current?.click()}
            style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', color: colors.primary, fontSize: '13px', fontWeight: 600, fontFamily: 'inherit' }}
          >
            {imagePreview ? "Change photo" : "Add a photo"}
          </button>
          {imagePreview && (
            <>
              {' · '}
              <button
                onClick={() => setImageFile(null)}
                style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', color: colors.textSecondary, fontSize: '13px', fontFamily: 'inherit' }}
              >
                Remove
              </button>
            </>
          )}
          <p style={{ margin: `${spacing.xs} 0 0`, fontSize: '12px', color: colors.textTertiary }}>Optional</p>
        </div>
      </div>

      {/* ── Ingredients ──────────────────────────────────────────────────── */}
      <div ref={ingredientsRef} style={{ marginBottom: spacing.xl }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: spacing.sm }}>
          <h3 style={{ ...sectionTitle(colors), margin: 0 }}>Ingredients</h3>
          <button
            onClick={() => setPasteTarget(pasteTarget === 'ingredients' ? null : 'ingredients')}
            style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', color: colors.primary, fontSize: '12px', fontWeight: 600, fontFamily: 'inherit', display: 'flex', alignItems: 'center', gap: spacing.xs }}
          >
            <ClipboardPaste size={13} /> Paste a list
          </button>
        </div>

        {pasteTarget === 'ingredients' && (
          <PasteBox
            colors={colors}
            placeholder="2 cups flour
1 tsp salt
3 cloves garlic, minced"
            hint="One per line. Quantities and units are pulled out automatically."
            value={pasteText}
            onChange={setPasteText}
            onApply={applyPaste}
            onCancel={() => { setPasteText(''); setPasteTarget(null); }}
          />
        )}

        {draft.ingredients.map((ing, i) => {
          const qtyFlagged = isUncertain(draft, `ingredients.${i}.quantity`);
          const itemFlagged = isUncertain(draft, `ingredients.${i}.item`);
          return (
            <div key={i} style={{ marginBottom: spacing.sm }}>
              <div style={{ display: 'flex', gap: spacing.xs, alignItems: 'center' }}>
                <input
                  style={{ ...(qtyFlagged ? inputUncertain(colors) : inputStyle(colors)), width: '68px' }}
                  placeholder="1 ½" aria-label={`Ingredient ${i + 1} quantity`}
                  value={ing.quantity} onChange={e => updateIng(i, 'quantity', e.target.value)}
                />
                <input
                  style={{ ...inputStyle(colors), width: '76px' }}
                  placeholder="cup" aria-label={`Ingredient ${i + 1} unit`}
                  value={ing.unit} onChange={e => updateIng(i, 'unit', e.target.value)}
                />
                <input
                  style={{ ...(itemFlagged ? inputUncertain(colors) : inputStyle(colors)), flex: 1 }}
                  placeholder="Ingredient" aria-label={`Ingredient ${i + 1} name`}
                  value={ing.item} onChange={e => updateIng(i, 'item', e.target.value)}
                />
                <button
                  onClick={() => toggleRow(i)} aria-label={`More options for ingredient ${i + 1}`}
                  aria-expanded={expandedRows.has(i)}
                  style={{ background: 'none', border: 'none', cursor: 'pointer', color: ing.notes || !ing.scalable ? colors.primary : colors.textTertiary, padding: spacing.xs, display: 'flex' }}
                >
                  {expandedRows.has(i) ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                </button>
                <button
                  onClick={() => removeIng(i)} aria-label={`Remove ingredient ${i + 1}`}
                  style={{ background: 'none', border: 'none', cursor: 'pointer', color: colors.textSecondary, padding: spacing.xs, display: 'flex' }}
                >
                  <X size={14} />
                </button>
              </div>

              {expandedRows.has(i) && (
                <div style={{ display: 'flex', gap: spacing.md, alignItems: 'center', padding: `${spacing.sm} 0 0 ${spacing.sm}` }}>
                  <input
                    style={{ ...inputStyle(colors), flex: 1, fontSize: '13px' }}
                    placeholder="Notes — finely diced, room temperature…"
                    aria-label={`Ingredient ${i + 1} notes`}
                    value={ing.notes} onChange={e => updateIng(i, 'notes', e.target.value)}
                  />
                  <Checkbox
                    checked={!!ing.scalable}
                    onChange={v => updateIng(i, 'scalable', v)}
                    label="Scales with servings"
                  />
                </div>
              )}
            </div>
          );
        })}

        <button onClick={() => setDraft(d => ({ ...d, ingredients: [...d.ingredients, emptyIngredient()] }))} style={btnAddRow(colors)}>
          + Add ingredient
        </button>
      </div>

      {/* ── Steps ────────────────────────────────────────────────────────── */}
      <div style={{ marginBottom: spacing.xl }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: spacing.sm }}>
          <h3 style={{ ...sectionTitle(colors), margin: 0 }}>Steps</h3>
          <button
            onClick={() => setPasteTarget(pasteTarget === 'steps' ? null : 'steps')}
            style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', color: colors.primary, fontSize: '12px', fontWeight: 600, fontFamily: 'inherit', display: 'flex', alignItems: 'center', gap: spacing.xs }}
          >
            <ClipboardPaste size={13} /> Paste steps
          </button>
        </div>

        {pasteTarget === 'steps' && (
          <PasteBox
            colors={colors}
            placeholder="1. Preheat the oven to 200C
2. Mix the dry ingredients"
            hint="One per line. Existing numbering is stripped."
            value={pasteText}
            onChange={setPasteText}
            onApply={applyPaste}
            onCancel={() => { setPasteText(''); setPasteTarget(null); }}
          />
        )}

        {draft.instructions.map((step, i) => (
          <div key={i} style={{ display: 'flex', gap: spacing.sm, marginBottom: spacing.sm, alignItems: 'flex-start' }}>
            <span style={{ width: '24px', height: '24px', borderRadius: borderRadius.full, background: colors.primary, color: colors.onPrimary, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '12px', fontWeight: 700, flexShrink: 0, marginTop: spacing.sm }}>
              {i + 1}
            </span>
            <textarea
              style={{ ...(isUncertain(draft, `instructions.${i}`) ? inputUncertain(colors) : inputStyle(colors)), flex: 1, minHeight: '60px', resize: 'vertical' }}
              placeholder={`Step ${i + 1}`} aria-label={`Step ${i + 1}`}
              value={step}
              onChange={e => setDraft(d => ({ ...d, instructions: d.instructions.map((s, idx) => idx === i ? e.target.value : s) }))}
            />
            <div style={{ display: 'flex', flexDirection: 'column', marginTop: spacing.xs }}>
              <button onClick={() => moveStep(i, -1)} disabled={i === 0} aria-label={`Move step ${i + 1} up`}
                style={{ background: 'none', border: 'none', cursor: i === 0 ? 'default' : 'pointer', color: i === 0 ? colors.textTertiary : colors.textSecondary, padding: '2px', display: 'flex' }}>
                <ChevronUp size={14} />
              </button>
              <button onClick={() => moveStep(i, 1)} disabled={i === draft.instructions.length - 1} aria-label={`Move step ${i + 1} down`}
                style={{ background: 'none', border: 'none', cursor: i === draft.instructions.length - 1 ? 'default' : 'pointer', color: i === draft.instructions.length - 1 ? colors.textTertiary : colors.textSecondary, padding: '2px', display: 'flex' }}>
                <ChevronDown size={14} />
              </button>
              <button onClick={() => setDraft(d => ({ ...d, instructions: d.instructions.length > 1 ? d.instructions.filter((_, idx) => idx !== i) : [''] }))}
                aria-label={`Remove step ${i + 1}`}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: colors.textSecondary, padding: '2px', display: 'flex' }}>
                <X size={14} />
              </button>
            </div>
          </div>
        ))}

        <button onClick={() => setDraft(d => ({ ...d, instructions: [...d.instructions, ''] }))} style={btnAddRow(colors)}>
          + Add step
        </button>
      </div>

      {/* ── Details ──────────────────────────────────────────────────────── */}
      <div>
        <button
          onClick={() => setShowDetails(v => !v)}
          aria-expanded={showDetails}
          style={{ display: 'flex', alignItems: 'center', gap: spacing.xs, background: 'none', border: 'none', padding: 0, cursor: 'pointer', fontFamily: 'inherit', ...sectionTitle(colors) }}
        >
          {"Details"} {showDetails ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
        </button>

        {showDetails && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: spacing.md, marginTop: spacing.md }}>
            <div>
              <label style={fieldLabel(colors)} htmlFor="recipe-description">Description</label>
              <textarea id="recipe-description" style={{ ...inputStyle(colors), minHeight: '70px', resize: 'vertical' }}
                value={draft.description} onChange={e => set('description', e.target.value)} />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: spacing.sm }}>
              <div>
                <label style={fieldLabel(colors)} htmlFor="recipe-servings">Servings</label>
                <input id="recipe-servings" type="number" min="1" style={inputStyle(colors)}
                  value={draft.servings} onChange={e => set('servings', e.target.value)} />
              </div>
              <div>
                <label style={fieldLabel(colors)} htmlFor="recipe-prep">Prep (min)</label>
                <input id="recipe-prep" type="number" min="0" style={inputStyle(colors)}
                  value={draft.prepTime} onChange={e => set('prepTime', e.target.value)} />
              </div>
              <div>
                <label style={fieldLabel(colors)} htmlFor="recipe-cook">Cook (min)</label>
                <input id="recipe-cook" type="number" min="0" style={inputStyle(colors)}
                  value={draft.cookTime} onChange={e => set('cookTime', e.target.value)} />
              </div>
            </div>

            <div>
              <span style={fieldLabel(colors)}>Difficulty</span>
              <div style={{ display: 'flex', gap: spacing.sm }}>
                {DIFFICULTIES.map(d => (
                  <button key={d} onClick={() => set('difficulty', d)}
                    aria-pressed={draft.difficulty === d}
                    style={{
                      padding: `${spacing.sm} ${spacing.lg}`, borderRadius: borderRadius.full,
                      border: `1px solid ${draft.difficulty === d ? colors.primary : colors.border}`,
                      background: draft.difficulty === d ? colors.primary : 'none',
                      color: draft.difficulty === d ? colors.onPrimary : colors.textSecondary,
                      cursor: 'pointer', fontFamily: 'inherit', fontSize: '13px', fontWeight: 600,
                    }}>{d}</button>
                ))}
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: spacing.sm }}>
              <div>
                <label style={fieldLabel(colors)} htmlFor="recipe-cuisine">Cuisine</label>
                <input id="recipe-cuisine" style={inputStyle(colors)} value={draft.cuisine} onChange={e => set('cuisine', e.target.value)} />
              </div>
              <div>
                <label style={fieldLabel(colors)} htmlFor="recipe-tags">Tags</label>
                <input id="recipe-tags" style={inputStyle(colors)} placeholder="comma, separated"
                  value={draft.tags} onChange={e => set('tags', e.target.value)} />
              </div>
            </div>

            <div>
              <label style={fieldLabel(colors)} htmlFor="recipe-attribution">
                Credit
              </label>
              <input id="recipe-attribution" style={inputStyle(colors)}
                placeholder="Book, author or site this came from"
                value={draft.attribution} onChange={e => set('attribution', e.target.value)} />
            </div>
          </div>
        )}
      </div>

      {error && <p style={errorText(colors)}>{error}</p>}
    </ModalShell>
  );
}

// ── Paste-a-block box ─────────────────────────────────────────────────────────

function PasteBox({ colors, placeholder, hint, value, onChange, onApply, onCancel }: {
  colors: Colors; placeholder: string; hint: string; value: string;
  onChange: (v: string) => void; onApply: () => void; onCancel: () => void;
}) {
  return (
    <div style={{ background: colors.background, border: `1px solid ${colors.border}`, borderRadius: borderRadius.xl, padding: spacing.md, marginBottom: spacing.md }}>
      <textarea
        autoFocus
        style={{ ...inputStyle(colors), minHeight: '96px', resize: 'vertical', fontFamily: 'ui-monospace, monospace', fontSize: '13px' }}
        placeholder={placeholder}
        value={value}
        onChange={e => onChange(e.target.value)}
      />
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: spacing.md, marginTop: spacing.sm }}>
        <span style={{ fontSize: '12px', color: colors.textTertiary }}>{hint}</span>
        <div style={{ display: 'flex', gap: spacing.sm }}>
          <button onClick={onCancel} style={{ ...btnGhost(colors), padding: `6px ${spacing.md}`, fontSize: '13px' }}>Cancel</button>
          <button onClick={onApply} disabled={!value.trim()} style={{ ...btnPrimary(colors, !value.trim()), padding: `6px ${spacing.md}`, fontSize: '13px' }}>Add</button>
        </div>
      </div>
    </div>
  );
}


/** The picked photo, drawn to fill a square canvas (object-fit: cover). Nothing is drawn where the browser cannot
 *  decode images (tests); the square stays. */
function PhotoPreview({ file, size, style }: { file: File; size: number; style?: React.CSSProperties }) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    let cancelled = false;
    const canvas = ref.current;
    if (!canvas || typeof createImageBitmap !== 'function') return;
    createImageBitmap(file).then(bmp => {
      if (cancelled) { bmp.close?.(); return; }
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const scale = window.devicePixelRatio || 1;
      canvas.width = size * scale; canvas.height = size * scale;
      const side = Math.min(bmp.width, bmp.height);
      ctx.drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, canvas.width, canvas.height);
      bmp.close?.();
    }).catch(() => { /* not an image the browser can read: the square stays empty */ });
    return () => { cancelled = true; };
  }, [file, size]);
  return <canvas ref={ref} role="img" aria-label="Recipe photo" width={size} height={size} style={{ width: size, height: size, ...style }} />;
}
