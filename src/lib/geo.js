// Browser Geolocation helpers. Coordinates come only from the device –
// there is no way in the UI to type or edit them.

const ERR = {
  1: ['permission_denied', 'Location permission was denied. Enable location for this site in your browser settings, then tap "Try again".'],
  2: ['position_unavailable', 'Your device could not determine its location. Turn on GPS / Location and try again.'],
  3: ['timeout', 'Getting your location took too long. Move near a window or outdoors and try again.'],
};

function toFix(pos) {
  return {
    lat: pos.coords.latitude,
    lng: pos.coords.longitude,
    accuracy: Math.round(pos.coords.accuracy * 10) / 10,
    timestamp: new Date(pos.timestamp || Date.now()).toISOString(),
  };
}

function makeErr(kind, message) {
  const e = new Error(message);
  e.kind = kind;
  return e;
}

/**
 * Watches GPS for up to `timeoutMs`, resolving early once accuracy <= desiredAccuracy.
 * Resolves with the most accurate fix seen; rejects if none.
 */
export function getBestPosition({ timeoutMs = 20000, desiredAccuracy = 25 } = {}) {
  return new Promise((resolve, reject) => {
    if (!window.isSecureContext) return reject(makeErr('insecure_context', 'Location needs a secure (https://) link.'));
    if (!('geolocation' in navigator)) return reject(makeErr('unsupported', 'This browser does not support location.'));
    let best = null;
    let lastErr = null;
    let done = false;
    let watchId = null;
    const finish = (forcedErr) => {
      if (done) return;
      done = true;
      if (watchId != null) navigator.geolocation.clearWatch(watchId);
      clearTimeout(timer);
      if (forcedErr) return reject(forcedErr);
      if (best) return resolve(best);
      reject(lastErr || makeErr('timeout', ERR[3][1]));
    };
    watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const fix = toFix(pos);
        if (!best || fix.accuracy < best.accuracy) best = fix;
        if (fix.accuracy <= desiredAccuracy) finish();
      },
      (err) => {
        const [kind, msg] = ERR[err.code] || ['unknown', err.message || 'Unknown location error'];
        lastErr = makeErr(kind, msg);
        if (err.code === 1) finish(lastErr);
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: timeoutMs },
    );
    const timer = setTimeout(() => finish(), timeoutMs);
  });
}

/** Continuous watcher; returns stop(). */
export function watchLocation(onFix, onError) {
  if (!('geolocation' in navigator)) return () => {};
  const id = navigator.geolocation.watchPosition(
    (pos) => onFix(toFix(pos)),
    (err) => onError?.(makeErr(...(ERR[err.code] || ['unknown', err.message]))),
    { enableHighAccuracy: true, maximumAge: 0, timeout: 30000 },
  );
  return () => navigator.geolocation.clearWatch(id);
}

/** Reverse geocoding via OpenStreetMap Nominatim (free, no key). */
export async function reverseGeocode(lat, lng) {
  try {
    const u = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&zoom=18&addressdetails=1&accept-language=en`;
    const res = await fetch(u, { headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const j = await res.json();
    const a = j.address || {};
    return {
      address: j.display_name || '',
      city: a.city || a.town || a.village || a.municipality || a.city_district || a.suburb || a.county || a.state_district || '',
      state: a.state || '',
      postcode: a.postcode || '',
    };
  } catch {
    return null; // address is optional – the visit is still accepted and flagged "address unavailable"
  }
}

export function distanceM(a, b) {
  const R = 6371000, rad = (x) => (x * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
