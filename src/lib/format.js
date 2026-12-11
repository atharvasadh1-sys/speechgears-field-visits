const TZ = 'Asia/Kolkata';

export const fmtDate = (iso) =>
  iso ? new Intl.DateTimeFormat('en-IN', { timeZone: TZ, day: '2-digit', month: 'short', year: 'numeric' }).format(new Date(iso)) : '—';
export const fmtTime = (iso) =>
  iso ? new Intl.DateTimeFormat('en-IN', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: true }).format(new Date(iso)) : '—';
export const fmtDateTime = (iso) => (iso ? `${fmtDate(iso)}, ${fmtTime(iso)}` : '—');
export const fmtDateTimeSec = (iso) =>
  iso ? new Intl.DateTimeFormat('en-IN', { timeZone: TZ, day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true }).format(new Date(iso)) + ' IST' : '—';

/** YYYY-MM-DD in IST for a date */
export const istDateKey = (d = new Date()) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(d));

export const istDayStart = (ymd) => `${ymd}T00:00:00+05:30`;
export const istNextDayStart = (ymd) => {
  const d = new Date(`${ymd}T00:00:00+05:30`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString();
};
export const daysAgoKey = (n) => istDateKey(Date.now() - n * 86400000);

export const fmtCoord = (lat, lng) =>
  lat == null || lng == null ? '—' : `${Number(lat).toFixed(6)}, ${Number(lng).toFixed(6)}`;
export const mapsLink = (lat, lng) => `https://www.google.com/maps?q=${lat},${lng}`;
