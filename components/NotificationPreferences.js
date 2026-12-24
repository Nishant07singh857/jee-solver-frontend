import React, { useState } from 'react';
import { BellRing } from 'lucide-react';
import { useNotificationPreferences } from '../lib/useNotifications';

// Guide Layer 20: notification preferences (profile/settings).
// Toggle dabate hi save hota hai (PUT /users/notification-preferences);
// fail ho toh toggle purani value par wapas + saaf error. Email/push
// provider abhi configured nahi hai -- ye baat UI mein saaf likhi hai,
// nakli "email aayega" wala daawa nahi; choices abhi se save hoti hain
// taaki provider judte hi wahi lagu hon.
const FIELDS = [
  {
    key: 'emailReminders',
    label: 'Email reminders',
    hint: 'Planned: study reminders by email once delivery is active.',
  },
  {
    key: 'pushReminders',
    label: 'Push notifications',
    hint: 'Battle wins, streak milestones, mock results and reminders.',
  },
  {
    key: 'weeklyReport',
    label: 'Weekly progress report',
    hint: 'Planned: one summary email a week once delivery is active.',
  },
];

const NotificationPreferences = () => {
  const {
    prefs, setPrefs, loadError, setLoadError, refresh, save,
  } = useNotificationPreferences();
  const [savingKey, setSavingKey] = useState(null);
  const [message, setMessage] = useState('');

  const handleToggle = async (key) => {
    if (!prefs || savingKey) return;
    const previous = prefs;
    const next = { ...prefs, [key]: !prefs[key] };
    setPrefs(next);
    setSavingKey(key);
    setMessage('');
    try {
      await save(next);
      setMessage('Notification preferences saved.');
    } catch (err) {
      setPrefs(previous);
      setMessage(
        err.code === 'AUTH_REQUIRED'
          ? err.message
          : err.response?.data?.detail
            || 'Could not save. Your previous setting is unchanged.'
      );
    } finally {
      setSavingKey(null);
    }
  };

  return (
    <div>
      <h3 className="text-2xl font-bold text-white mb-2 flex items-center gap-2">
        <BellRing className="text-blue-400" size={24} aria-hidden="true" />
        Notification Preferences
      </h3>
      <p className="text-sm text-gray-400 mb-6">
        In-app notifications (dashboard bell) are active now. Email,
        push and the weekly report are off by default and stay off
        until you turn them on below. Email and
        push delivery is not active yet: it needs a provider plus the
        reminder/report scheduler, so saving a choice below does not
        start any email or push today.
      </p>

      {loadError && (
        <div>
          <p role="alert" className="text-sm text-red-300 mb-3">{loadError}</p>
          <button
            type="button"
            onClick={() => { setLoadError(''); refresh(); }}
            className="bg-blue-600 hover:bg-blue-500 text-white font-bold py-2 px-5 rounded-lg"
          >
            Retry
          </button>
        </div>
      )}

      {!prefs && !loadError && (
        <p role="status" className="text-sm text-gray-400">
          Loading preferences…
        </p>
      )}

      {prefs && (
        <div className="space-y-5">
          {FIELDS.map((field) => {
            const on = prefs[field.key] === true;
            const saving = savingKey === field.key;
            return (
              <div
                key={field.key}
                className="flex items-center justify-between gap-4"
              >
                <div>
                  <p className="font-semibold text-white">{field.label}</p>
                  <p className="text-sm text-gray-400">{field.hint}</p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={on}
                  aria-label={field.label}
                  disabled={Boolean(savingKey)}
                  onClick={() => handleToggle(field.key)}
                  className={`relative w-14 h-8 rounded-full transition-colors shrink-0 ${on ? 'bg-blue-600' : 'bg-white/15'} ${savingKey ? 'opacity-60' : ''}`}
                >
                  <span
                    className="absolute top-1 w-6 h-6 rounded-full bg-white transition-all"
                    style={{ left: on ? '26px' : '4px' }}
                  />
                  <span className="sr-only">{saving ? 'Saving…' : on ? 'On' : 'Off'}</span>
                </button>
              </div>
            );
          })}
        </div>
      )}

      {message && (
        <p role="status" className="text-sm text-gray-300 mt-4">{message}</p>
      )}
    </div>
  );
};

export default NotificationPreferences;
