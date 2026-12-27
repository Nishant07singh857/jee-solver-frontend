import React, { useState } from 'react';
import { BellRing } from 'lucide-react';
import { useNotificationPreferences } from '../lib/useNotifications';
import { apiErrorMessage } from '../lib/backendError';
import { toast } from '../lib/toast';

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
  const [retrying, setRetrying] = useState(false);
  const [message, setMessage] = useState('');
  const [messageIsError, setMessageIsError] = useState(false);

  const handleToggle = async (key) => {
    if (!prefs || savingKey) return;
    const previous = prefs;
    const next = { ...prefs, [key]: !prefs[key] };
    setPrefs(next);
    setSavingKey(key);
    setMessage('');
    setMessageIsError(false);
    try {
      await save(next);
      setMessage('Notification preferences saved.');
      toast('Notification preferences saved.', 'success');
    } catch (err) {
      setPrefs(previous);
      const msg = apiErrorMessage(err, 'That setting could not save. Your previous choice is unchanged — check your connection and try again.');
      setMessage(msg);
      setMessageIsError(true);
      toast(msg, 'error');
    } finally {
      setSavingKey(null);
    }
  };

  return (
    <div>
      <h3 className="text-2xl font-bold text-[var(--app-ink)] mb-2 flex items-center gap-2">
        <BellRing className="text-[var(--app-blue-text)]" size={24} aria-hidden="true" />
        Notification preferences
      </h3>
      <p className="text-sm text-[var(--app-text)] mb-6">
        In-app notifications (dashboard bell) are active now. Email,
        push and the weekly report are off by default and stay off
        until you turn them on below. Email and
        push delivery is not active yet: it needs a provider plus the
        reminder/report scheduler, so saving a choice below does not
        start any email or push today.
      </p>

      {loadError && (
        <div>
          <p role="alert" className="text-sm text-[var(--app-alert)] mb-3">{loadError}</p>
          <button
            type="button"
            disabled={retrying}
            aria-busy={retrying}
            onClick={async () => {
              if (retrying) return;
              setRetrying(true);
              setLoadError('');
              try { await refresh(); } finally { setRetrying(false); }
            }}
            className="bg-blue-700 hover:bg-blue-800 text-[#FFFFFF] font-bold py-2 px-5 min-h-[44px] rounded-lg disabled:opacity-60"
          >
            {retrying ? 'Retrying…' : 'Retry'}
          </button>
        </div>
      )}

      {!prefs && !loadError && (
        <p role="status" className="text-sm text-[var(--app-text)]">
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
                  <p className="font-semibold text-[var(--app-ink)]">
                    {field.label}{' '}
                    <span className="text-xs font-semibold text-[var(--app-amber-text)] border border-amber-300/40 rounded-full px-2 py-0.5 align-middle">
                      Delivery coming soon
                    </span>
                  </p>
                  <p id={`notif-pref-hint-${field.key}`} className="text-sm text-[var(--app-text)]">{field.hint} Your choice is saved now and applies when delivery starts.</p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={on}
                  aria-label={field.label}
                  aria-describedby={`notif-pref-hint-${field.key}`}
                  aria-busy={saving}
                  disabled={Boolean(savingKey)}
                  onClick={() => handleToggle(field.key)}
                  className={`relative w-14 h-11 shrink-0 bg-transparent ${savingKey ? 'opacity-60' : ''}`}
                >
                  {/* Visual track 32px hi rehta hai; button ka 44px
                      tap area global min-height se takrata nahi. */}
                  <span
                    aria-hidden="true"
                    className={`absolute left-0 top-1/2 -translate-y-1/2 w-14 h-8 rounded-full transition-colors ${on ? 'bg-blue-600' : 'bg-[var(--app-border-strong)]'}`}
                  >
                    <span
                      className="absolute top-1 w-6 h-6 rounded-full bg-white transition-all"
                      style={{ left: on ? '26px' : '4px' }}
                    />
                  </span>
                  <span className="sr-only">{saving ? 'Saving…' : on ? 'On' : 'Off'}</span>
                </button>
              </div>
            );
          })}
        </div>
      )}

      {message && (
        <p role={messageIsError ? 'alert' : 'status'} className={`text-sm mt-4 ${messageIsError ? 'text-[var(--app-alert)]' : 'text-[var(--app-text)]'}`}>{message}</p>
      )}
    </div>
  );
};

export default NotificationPreferences;
