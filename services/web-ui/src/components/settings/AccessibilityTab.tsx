// Ported from pantrypal_premium 6d1214c: the accessibility half of its settings tab for language and accessibility,
// without the language picker (Core is English only).
import { useId } from 'react';
import { Accessibility } from 'lucide-react';
import { getColors, spacing } from '../../colors';
import { useTheme } from '../../context/ThemeContext';
import { usePreferences, type PrefKey } from '../../preferences/PreferencesContext';
import { SettingsSection } from './index';

const A11Y: Array<{ key: PrefKey; label: string; help: string }> = [
  { key: 'reduceMotion', label: "Reduce motion", help: "Turns off animations, transitions and moving effects." },
  { key: 'reduceTransparency', label: "Reduce transparency", help: "Replaces see-through and blurred panels with solid backgrounds." },
  { key: 'highContrast', label: "Increase contrast", help: "Uses stronger text and border colours that are easier to read." },
];

type Choice = 'device' | 'on' | 'off';

function RadioRow({ name, value, options, onChange }: {
  name: string; value: string; options: Array<{ value: string; label: string; lang?: string }>; onChange: (v: string) => void;
}) {
  const { isDark, highContrast } = useTheme();
  const colors = getColors(isDark, highContrast);
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
      {options.map((o) => {
        const checked = o.value === value;
        return (
          <label key={o.value} lang={o.lang} style={{
            display: 'inline-flex', alignItems: 'center', gap: '8px', minHeight: '36px', padding: '6px 14px',
            borderRadius: '20px', cursor: 'pointer', fontSize: '14px',
            border: `1px solid ${checked ? colors.primary : colors.border}`,
            background: checked ? colors.primary : 'none',
            color: checked ? colors.onPrimary : colors.textPrimary,
          }}>
            <input type="radio" name={name} value={o.value} checked={checked} onChange={() => onChange(o.value)} style={{ accentColor: colors.primary }} />
            {o.label}
          </label>
        );
      })}
    </div>
  );
}

export function AccessibilityTab() {
  const { isDark, highContrast } = useTheme();
  const colors = getColors(isDark, highContrast);
  const { os, overrides, setOverride } = usePreferences();
  const baseId = useId();

  const choiceOf = (key: PrefKey): Choice => (overrides[key] === undefined ? 'device' : overrides[key] ? 'on' : 'off');
  const choices = [
    { value: 'device', label: "Follow device" },
    { value: 'on', label: "On" },
    { value: 'off', label: "Off" },
  ];

  return (
    <>
      <SettingsSection icon={Accessibility} title="Accessibility" description="By default pantryPal follows the accessibility settings on your device. Choose On or Off to override them here.">
        {A11Y.map(({ key, label, help }) => {
          const labelId = `${baseId}-${key}`;
          const descId = `${baseId}-${key}-desc`;
          return (
            <div key={key} role="radiogroup" aria-labelledby={labelId} aria-describedby={descId} style={{ marginBottom: spacing.lg }}>
              <div id={labelId} style={{ fontWeight: 600, color: colors.textPrimary, marginBottom: '4px', fontSize: '14px' }}>{label}</div>
              <div style={{ color: colors.textSecondary, fontSize: '13px', marginBottom: '10px' }}>{help}</div>
              <RadioRow name={`${labelId}-choice`} value={choiceOf(key)} options={choices}
                onChange={(v) => setOverride(key, v === 'device' ? null : v === 'on')} />
              <div id={descId} style={{ color: colors.textTertiary, fontSize: '12px', marginTop: '6px' }}>
                {os[key] ? "Your device: on" : "Your device: off"}
              </div>
            </div>
          );
        })}
      </SettingsSection>
    </>
  );
}

export default AccessibilityTab;
