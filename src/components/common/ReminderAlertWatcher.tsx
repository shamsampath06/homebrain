import React, { useEffect, useRef, useState } from 'react';
import { Bell, BellRing, Check, Clock, X, Volume2 } from 'lucide-react';
import { useHomeBrain } from '../../context/HomeBrainContext';

interface ActiveAlert {
  alertKey: string;
  reminderId?: string;
  eventId?: string;
  title: string;
  subtitle: string;
  triggerLabel: string;
  priority?: string;
  isFromEvent?: boolean;
}

const FIRED_STORAGE_KEY = 'homebrain_fired_reminders_v1';
const FIRE_WINDOW_MS = 30 * 60 * 1000; // Fire if within 30 mins after scheduled time

function getFiredSet(): Set<string> {
  try {
    const raw = localStorage.getItem(FIRED_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return new Set<string>(parsed);
    }
  } catch {}
  return new Set<string>();
}

function markFired(key: string): void {
  try {
    const set = getFiredSet();
    set.add(key);
    // Keep only last 200 entries so localStorage stays compact
    const arr = Array.from(set).slice(-200);
    localStorage.setItem(FIRED_STORAGE_KEY, JSON.stringify(arr));
  } catch {}
}

export function formatTime12h(hhmm: string): string {
  const m = String(hhmm || '').match(/^(\d{1,2}):(\d{2})/);
  if (!m) return hhmm;
  let h = parseInt(m[1], 10);
  const mins = m[2];
  const ampm = h >= 12 ? 'PM' : 'AM';
  h = h % 12 || 12;
  return `${h}:${mins} ${ampm}`;
}

export function subtractMinutesLocal(dateStr: string, timeStr: string, offsetMinutes: number): { date: string; time: string } {
  const [y, mo, d] = (dateStr || '').split('-').map(Number);
  const [hh, mm] = (timeStr || '10:00').split(':').map(Number);
  if (!y || !mo || !d) return { date: dateStr, time: timeStr };
  const dt = new Date(y, mo - 1, d, isNaN(hh) ? 10 : hh, isNaN(mm) ? 0 : mm, 0, 0);
  dt.setMinutes(dt.getMinutes() - offsetMinutes);
  const outDate = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
  const outTime = `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
  return { date: outDate, time: outTime };
}

function parseTriggerDate(raw?: string): { ms: number; label: string } | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();

  // If explicit timezone offset (Z or ±HH:MM) is present, honor it directly via native Date parser
  if (/(?:Z|[+-]\d{2}:?\d{2})$/i.test(trimmed)) {
    const parsedTz = new Date(trimmed);
    if (!isNaN(parsedTz.getTime())) {
      const dateStr = `${parsedTz.getFullYear()}-${String(parsedTz.getMonth() + 1).padStart(2, '0')}-${String(parsedTz.getDate()).padStart(2, '0')}`;
      const hhmm = `${String(parsedTz.getHours()).padStart(2, '0')}:${String(parsedTz.getMinutes()).padStart(2, '0')}`;
      return { ms: parsedTz.getTime(), label: `${dateStr} at ${formatTime12h(hhmm)}` };
    }
  }

  // Match naive local "YYYY-MM-DD HH:MM" or "YYYY-MM-DDTHH:MM" (with optional AM/PM)
  const m = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})[T\s]+(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)?/i);
  if (m) {
    const year = parseInt(m[1], 10);
    const month = parseInt(m[2], 10) - 1;
    const day = parseInt(m[3], 10);
    let hours = parseInt(m[4], 10);
    const mins = parseInt(m[5], 10);
    const ampm = m[6]?.toUpperCase();
    if (ampm === 'PM' && hours < 12) hours += 12;
    if (ampm === 'AM' && hours === 12) hours = 0;
    const dt = new Date(year, month, day, hours, mins, 0, 0);
    if (!isNaN(dt.getTime())) {
      const hhmm = `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
      return { ms: dt.getTime(), label: `${m[1]}-${m[2]}-${m[3]} at ${formatTime12h(hhmm)}` };
    }
  }

  const parsed = new Date(trimmed);
  if (!isNaN(parsed.getTime())) {
    const hhmm = `${String(parsed.getHours()).padStart(2, '0')}:${String(parsed.getMinutes()).padStart(2, '0')}`;
    return { ms: parsed.getTime(), label: formatTime12h(hhmm) };
  }
  return null;
}

function playReminderChime(): void {
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const playTone = (freq: number, start: number, duration: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(0.18, start + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + duration);
    };

    // Pleasant two-note notification chime (C6 -> E6 -> G6)
    playTone(1046.5, now, 0.25);
    playTone(1318.5, now + 0.16, 0.25);
    playTone(1568.0, now + 0.32, 0.38);

    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 1000);
  } catch {
    // Browser autoplay policy may block audio until first user gesture; fail silently
  }
}

export const ReminderAlertWatcher: React.FC = () => {
  const { reminders, events, toggleReminder, updateReminder, isAuthenticated } = useHomeBrain();
  const [activeAlerts, setActiveAlerts] = useState<ActiveAlert[]>([]);
  const [notifPerm, setNotifPerm] = useState<NotificationPermission>(
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'denied'
  );
  const remindersRef = useRef(reminders);
  const eventsRef = useRef(events);

  useEffect(() => {
    remindersRef.current = reminders;
  }, [reminders]);

  useEffect(() => {
    eventsRef.current = events;
  }, [events]);

  useEffect(() => {
    if (!isAuthenticated) return;

    const checkDueReminders = () => {
      const nowMs = Date.now();
      const fired = getFiredSet();
      const newlyDue: ActiveAlert[] = [];
      const coveredEventIds = new Set<string>();

      // 1. Check explicit Reminders table items
      for (const r of remindersRef.current || []) {
        if (!r || r.completed) continue;
        if (r.eventId) coveredEventIds.add(r.eventId);
        const dtStr = r.dateTime || (r as any).date_time;
        const parsed = parseTriggerDate(dtStr);
        if (!parsed) continue;

        const diff = nowMs - parsed.ms;
        if (diff >= 0 && diff <= FIRE_WINDOW_MS) {
          const alertKey = `rem::${r.id}::${dtStr}`;
          if (!fired.has(alertKey)) {
            markFired(alertKey);
            newlyDue.push({
              alertKey,
              reminderId: r.id,
              eventId: r.eventId,
              title: r.title || 'Family Reminder',
              subtitle: r.assignedMemberName ? `Assigned to ${r.assignedMemberName}` : (r.category || 'Reminder'),
              triggerLabel: parsed.label,
              priority: r.priority || 'High'
            });
          }
        }
      }

      // 2. Check Calendar events that have reminderMinutesBefore enabled (if not already covered by a linked reminder)
      for (const ev of eventsRef.current || []) {
        if (!ev || !ev.reminder || !ev.reminderMinutesBefore || ev.reminderMinutesBefore <= 0) continue;
        if (coveredEventIds.has(ev.id)) continue;
        if (!ev.date || !ev.time) continue;

        const sub = subtractMinutesLocal(ev.date, ev.time, ev.reminderMinutesBefore);
        const triggerStr = `${sub.date} ${sub.time}`;
        const parsed = parseTriggerDate(triggerStr);
        if (!parsed) continue;

        const diff = nowMs - parsed.ms;
        if (diff >= 0 && diff <= FIRE_WINDOW_MS) {
          const alertKey = `evt::${ev.id}::${triggerStr}`;
          if (!fired.has(alertKey)) {
            markFired(alertKey);
            newlyDue.push({
              alertKey,
              eventId: ev.id,
              title: `Upcoming Event (${ev.reminderMinutesBefore}m): ${ev.title}`,
              subtitle: `Starts at ${formatTime12h(ev.time)}${ev.location ? ` • ${ev.location}` : ''}`,
              triggerLabel: parsed.label,
              priority: ev.priority || 'High',
              isFromEvent: true
            });
          }
        }
      }

      if (newlyDue.length > 0) {
        playReminderChime();
        setActiveAlerts(prev => {
          const existingKeys = new Set(prev.map(a => a.alertKey));
          const merged = [...newlyDue.filter(a => !existingKeys.has(a.alertKey)), ...prev];
          return merged.slice(0, 5);
        });

        // Fire OS / Browser Desktop Notification if permitted
        if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
          for (const alert of newlyDue) {
            try {
              new Notification(`🔔 HomeBrain: ${alert.title}`, {
                body: `${alert.subtitle} (${alert.triggerLabel})`,
                tag: alert.alertKey
              });
            } catch {}
          }
        }
      }
    };

    checkDueReminders();
    const timer = window.setInterval(checkDueReminders, 10000);
    return () => window.clearInterval(timer);
  }, [isAuthenticated, reminders, events]);

  const handleDismiss = (alertKey: string) => {
    setActiveAlerts(prev => prev.filter(a => a.alertKey !== alertKey));
  };

  const handleMarkDone = (alert: ActiveAlert) => {
    if (alert.reminderId) {
      toggleReminder(alert.reminderId);
    }
    handleDismiss(alert.alertKey);
  };

  const handleSnooze5m = (alert: ActiveAlert) => {
    if (alert.reminderId) {
      const snoozed = new Date(Date.now() + 5 * 60 * 1000);
      const nextDateTime = `${snoozed.getFullYear()}-${String(snoozed.getMonth() + 1).padStart(2, '0')}-${String(snoozed.getDate()).padStart(2, '0')} ${String(snoozed.getHours()).padStart(2, '0')}:${String(snoozed.getMinutes()).padStart(2, '0')}`;
      updateReminder(alert.reminderId, { dateTime: nextDateTime, completed: false });
    }
    handleDismiss(alert.alertKey);
  };

  const handleEnableBrowserNotifs = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    try {
      const perm = await Notification.requestPermission();
      setNotifPerm(perm);
      if (perm === 'granted') {
        new Notification('HomeBrain Alerts Enabled', {
          body: 'You will now receive live desktop notifications when family reminders are due.'
        });
      }
    } catch {}
  };

  if (activeAlerts.length === 0) return null;

  return (
    <div className="fixed top-4 right-4 z-[100] flex flex-col gap-3 max-w-sm w-[calc(100vw-2rem)] pointer-events-auto">
      {activeAlerts.map(alert => (
        <div
          key={alert.alertKey}
          className="rounded-2xl bg-white dark:bg-slate-900 border-2 border-indigo-500/80 dark:border-indigo-400/70 shadow-2xl p-4 animate-fadeIn backdrop-blur-xl"
        >
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-100 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0 animate-bounce">
              <BellRing className="w-5 h-5" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 flex items-center gap-1">
                  <Volume2 className="w-3 h-3" /> Reminder Due
                </span>
                <button
                  onClick={() => handleDismiss(alert.alertKey)}
                  className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-0.5 rounded-lg"
                  aria-label="Dismiss reminder"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <h4 className="font-bold text-sm text-slate-900 dark:text-white mt-1.5 leading-snug">
                {alert.title}
              </h4>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {alert.subtitle} • {alert.triggerLabel}
              </p>

              <div className="flex items-center flex-wrap gap-2 mt-3">
                {alert.reminderId && (
                  <>
                    <button
                      onClick={() => handleMarkDone(alert)}
                      className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1 shadow-sm transition-colors"
                    >
                      <Check className="w-3.5 h-3.5" /> Done
                    </button>
                    <button
                      onClick={() => handleSnooze5m(alert)}
                      className="px-3 py-1.5 rounded-xl bg-amber-100 hover:bg-amber-200 dark:bg-amber-950/70 dark:hover:bg-amber-900 text-amber-800 dark:text-amber-200 text-xs font-semibold flex items-center gap-1 transition-colors"
                    >
                      <Clock className="w-3.5 h-3.5" /> Snooze 5m
                    </button>
                  </>
                )}
                {notifPerm === 'default' && (
                  <button
                    onClick={() => void handleEnableBrowserNotifs()}
                    className="px-2.5 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 text-[11px] font-semibold flex items-center gap-1 transition-colors"
                  >
                    <Bell className="w-3 h-3" /> Enable Desktop Alerts
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
};
