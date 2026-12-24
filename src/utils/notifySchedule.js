// Defaults for the scheduled pushes (journal reminder, daily summary, the
// economic-calendar alert, news-impact, weekly summary). Mirrors the Worker's DEFAULT_SETTINGS;
// shared by the profile's notification settings and the news page's calendar
// switch so the two always agree.
export const SCHEDULE_DEFAULTS = {
  journal: { enabled: false, time: '21:00' },
  summary: { enabled: false, time: '22:00' },
  calendar: { enabled: false },
  newsImpact: { enabled: false },
  // 0 is Sunday: the week has ended and the next one is about to open.
  weekly: { enabled: false, day: 0, time: '08:00' },
};

/** A schedule from the Worker with every missing section filled in. */
export function withScheduleDefaults(s) {
  return {
    journal: { ...SCHEDULE_DEFAULTS.journal, ...(s?.journal || {}) },
    summary: { ...SCHEDULE_DEFAULTS.summary, ...(s?.summary || {}) },
    calendar: { ...SCHEDULE_DEFAULTS.calendar, ...(s?.calendar || {}) },
    newsImpact: { ...SCHEDULE_DEFAULTS.newsImpact, ...(s?.newsImpact || {}) },
    weekly: { ...SCHEDULE_DEFAULTS.weekly, ...(s?.weekly || {}) },
  };
}
