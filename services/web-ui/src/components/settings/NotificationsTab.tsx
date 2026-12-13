import { useId } from 'react';
import { spacing } from '../../colors';
import { Toggle, SettingsSection, SettingRow, useSettingsStyles } from './index';
import { BellRing, Clock } from 'lucide-react';

interface NotificationsTabProps {
  notifPrefs: any;
  setNotifPrefs: (updater: any) => void;
  saveNotifPrefs: () => void;
  notifSaving: boolean;
}

export function NotificationsTab({ notifPrefs, setNotifPrefs, saveNotifPrefs, notifSaving }: NotificationsTabProps) {
  const fid = useId();
  const ss = useSettingsStyles();
  const alertTypes = [
    { key: 'notify_expired',  label: "Expired items",     desc: "Items whose date has passed" },
    { key: 'notify_tomorrow', label: "Expiring tomorrow", desc: "Items expiring within the next 24 hours" },
    { key: 'notify_soon',     label: "Expiring soon",     desc: "Items expiring within 2–3 days" },
    { key: 'notify_reminder', label: "Upcoming reminders", desc: (notifPrefs.warning_threshold === 1 ? `Items expiring within ${notifPrefs.warning_threshold} day` : `Items expiring within ${notifPrefs.warning_threshold} days`) },
  ];

  return (
    <>
      <SettingsSection icon={BellRing} title="Alert types" description="Choose which expiry alerts you receive. Push notifications are delivered via the mobile app.">
        {alertTypes.map(({ key, label, desc }, i, arr) => (
          <SettingRow key={key} label={label} description={desc} last={i === arr.length - 1}>
            <Toggle label={label} checked={!!notifPrefs[key]} onChange={(v) => setNotifPrefs(p => ({ ...p, [key]: v }))} />
          </SettingRow>
        ))}
      </SettingsSection>

      <SettingsSection icon={Clock} title="Schedule" description="When daily alerts are sent, and how far ahead to look for upcoming expiries.">
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: spacing.lg }}>
          <div>
            <label htmlFor={`${fid}-time`} style={ss.label}>Daily alert time</label>
            <input id={`${fid}-time`} type="time" value={notifPrefs.notification_time} onChange={e => setNotifPrefs(p => ({ ...p, notification_time: e.target.value }))} style={ss.input} />
          </div>
          <div>
            <label htmlFor={`${fid}-days`} style={ss.label}>Look-ahead window (days)</label>
            <input id={`${fid}-days`} type="number" min="1" max="30" value={notifPrefs.warning_threshold} onChange={e => setNotifPrefs(p => ({ ...p, warning_threshold: parseInt(e.target.value) || 7 }))} style={ss.input} />
          </div>
        </div>
        <div style={{ marginTop: spacing.lg, display: 'flex', alignItems: 'center', gap: spacing.lg, flexWrap: 'wrap' }}>
          <button onClick={saveNotifPrefs} disabled={notifSaving} style={{ ...ss.primaryBtn, opacity: notifSaving ? 0.7 : 1, cursor: notifSaving ? 'not-allowed' : 'pointer' }}>
            {notifSaving ? "Saving…" : "Save preferences"}
          </button>
          <span style={ss.help}>Changes sync next time the mobile app refreshes your pantry.</span>
        </div>
      </SettingsSection>
    </>
  );
}
