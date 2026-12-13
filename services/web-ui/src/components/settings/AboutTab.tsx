import { getColors, spacing } from '../../colors';
import { useTheme } from '../../context/ThemeContext';
import { SettingsSection, SettingRow, useSettingsStyles } from './index';
import { Boxes, Info } from 'lucide-react';

export function AboutTab({ onReplayTour, userId }: { onReplayTour?: () => void; userId?: string }) {
  const { isDark, highContrast } = useTheme();
  const colors = getColors(isDark, highContrast);
  const ss = useSettingsStyles();
  return (
    <>
      <SettingsSection icon={Info} title="About pantryPal" description="App version and platform details.">
        {onReplayTour && (
          <SettingRow label="Feature tour" description="Replay the guided walkthrough">
            <button onClick={onReplayTour} style={ss.secondaryBtn}>Replay tour</button>
          </SettingRow>
        )}
        <SettingRow label="App version">
          <span style={{ color: colors.textPrimary, fontWeight: '600', fontSize: '14px' }}>2.0.0</span>
        </SettingRow>
        <SettingRow label="Platform">
          <span style={{ color: colors.textPrimary, fontWeight: '600', fontSize: '14px' }}>Web dashboard</span>
        </SettingRow>
        <SettingRow label="Contact us" description="Questions or issues? We're happy to help." last>
          <a href="mailto:support@palstack.io?subject=PantryPal Support" style={{ color: colors.primary, fontWeight: '600', fontSize: '14px', textDecoration: 'none' }}>support@palstack.io</a>
        </SettingRow>

        <div style={{ textAlign: 'center', marginTop: spacing.xl, paddingTop: spacing.xl, borderTop: `1px solid ${colors.border}` }}>
          <img src="/pantryPal.png" alt="pantryPal" style={{ width: '48px', height: '48px', marginBottom: spacing.sm }} />
          <div style={{ fontSize: '20px', fontWeight: 'bold', color: colors.textPrimary }}>pantryPal</div>
          <div style={{ fontSize: '14px', color: colors.textSecondary, marginTop: spacing.xs }}>Smart household pantry management</div>
          <div style={{ marginTop: spacing.md, display: 'flex', justifyContent: 'center', gap: spacing.md, flexWrap: 'wrap' }}>
            <a href="https://palstack.io/pantrypal" target="_blank" rel="noopener noreferrer" style={{ color: colors.primary, textDecoration: 'none', fontSize: '14px' }}>pantryPal</a>
            <a href="https://palstack.io" target="_blank" rel="noopener noreferrer" style={{ color: colors.primary, textDecoration: 'none', fontSize: '14px' }}>palStack</a>
          </div>
        </div>
      </SettingsSection>

      <SettingsSection icon={Boxes} title="Part of palStack">
        <div style={{ display: 'flex', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.md }}>
          <img src="/palstack.png" alt="palStack" style={{ width: '24px', height: '24px' }} />
          <h3 style={{ margin: 0, color: colors.textPrimary, fontSize: '16px' }}>The palStack family</h3>
        </div>
        <p style={{ color: colors.textSecondary, lineHeight: 1.6, marginBottom: spacing.md }}>
          <>pantryPal is part of the <strong style={{ color: colors.textPrimary }}>palStack</strong> family of applications designed to simplify everyday life.</>
        </p>
        <p style={{ color: colors.textSecondary, lineHeight: 1.6, fontStyle: 'italic', marginBottom: spacing.md }}>
          "That's what pals do – they show up and help with the everyday stuff."
        </p>
        <p style={{ color: colors.textSecondary, lineHeight: 1.6, fontSize: '14px', margin: 0 }}>
          palStack is a collection of practical, privacy-focused tools that help you manage your home, track your inventory, and organize your life.
        </p>
      </SettingsSection>
    </>
  );
}
