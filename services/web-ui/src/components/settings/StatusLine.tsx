/**
 * A settings form's result line (2026-11-16 design audit). SettingsPage still marks a message with a leading check or
 * cross so callers did not have to change; this reads that mark for the tone and never shows it: a line icon and the
 * success or danger colour say it instead (no emoji in our UI).
 */
import { CheckCircle2, AlertCircle } from 'lucide-react';
import { useTheme } from '../../context/ThemeContext';
import { getColors } from '../../colors';

export const statusTone = (m: string): 'ok' | 'bad' | 'neutral' =>
  m.startsWith('✅') ? 'ok' : m.startsWith('❌') ? 'bad' : 'neutral';
export const statusText = (m: string) => m.replace(/^[✅❌]️?\s*/, '');

export default function StatusLine({ message, okWhen }: { message: string; okWhen?: (m: string) => boolean }) {
  const { isDark, highContrast } = useTheme();
  const colors = getColors(isDark, highContrast);
  const tone = okWhen ? (okWhen(message) ? 'ok' : 'bad') : statusTone(message);
  const color = tone === 'ok' ? colors.success : tone === 'bad' ? colors.danger : colors.textSecondary;
  const Icon = tone === 'ok' ? CheckCircle2 : AlertCircle;
  return (
    // An error is an alert (read out at once), anything else a polite status (as in #42's settings messages).
    <div role={tone === 'bad' ? 'alert' : 'status'} style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 12, fontSize: '14px', color }}>
      {tone !== 'neutral' && <Icon size={16} aria-hidden="true" />}
      <span>{statusText(message)}</span>
    </div>
  );
}
