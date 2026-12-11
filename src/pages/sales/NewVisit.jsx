import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { MapPin, Camera, ClipboardList, CheckCircle2, RefreshCw, ExternalLink, AlertTriangle, Loader2, Send } from 'lucide-react';
import { supabase, PHOTO_BUCKET, errMsg } from '../../lib/supabase';
import { useAuth } from '../../lib/auth';
import { getBestPosition, reverseGeocode, watchLocation, distanceM } from '../../lib/geo';
import { sha256Hex, dHashHex, watermark, canvasToBlob } from '../../lib/image';
import { fmtDateTimeSec, fmtCoord, mapsLink } from '../../lib/format';
import { VISIT_TYPES, PURPOSES, INDIAN_STATES, ACCURACY_WARN_M } from '../../lib/constants';
import CameraCapture from '../../components/CameraCapture';
import MiniMap from '../../components/MiniMap';
import { Alert, Field, Spinner, StatusBadge } from '../../components/ui';

const EMPTY_FORM = { centre_name: '', doctor_name: '', contact_person: '', city: '', state: '', visit_type: '', purpose: '', remarks: '' };

function Step({ n, title, icon: Icon, done, active, children }) {
  return (
    <section className={`card overflow-hidden ${active ? 'ring-2 ring-teal-500/40' : ''}`}>
      <div className="flex items-center gap-3 border-b border-slate-100 px-4 py-3">
        <div className={`flex h-8 w-8 items-center justify-center rounded-full text-sm font-bold ${done ? 'bg-teal-600 text-white' : 'bg-navy-50 text-navy-700'}`}>
          {done ? <CheckCircle2 className="h-5 w-5" /> : n}
        </div>
        <h2 className="flex items-center gap-2 font-semibold text-navy-900"><Icon className="h-4 w-4 text-teal-600" />{title}</h2>
      </div>
      <div className="p-4">{children}</div>
    </section>
  );
}

export default function NewVisit() {
  const { user, profile } = useAuth();
  const started = useRef(false);
  const liveFix = useRef(null);

  const [visit, setVisit] = useState(null);
  const [startError, setStartError] = useState(null);

  const [loc, setLoc] = useState({ status: 'idle', fix: null, error: null });
  const [geo, setGeo] = useState(null);
  const [geoBusy, setGeoBusy] = useState(false);

  const [camOpen, setCamOpen] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const [camError, setCamError] = useState(null);
  const [photo, setPhoto] = useState(null);

  const [form, setForm] = useState(EMPTY_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState(null);
  const [result, setResult] = useState(null);

  const logError = (kind, message) => {
    if (visit?.id) supabase.rpc('log_capture_error', { p_visit_id: visit.id, p_kind: kind, p_message: message }).then(() => {});
  };

  // 1. Open a server-side draft (records server time the form was opened + visit ID)
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const device = {
      ua: navigator.userAgent, platform: navigator.platform, lang: navigator.language,
      screen: `${window.screen.width}x${window.screen.height}`, tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
    };
    supabase.rpc('start_visit', { p_device: device }).then(({ data, error }) => {
      if (error) setStartError(errMsg(error));
      else setVisit(data);
    });
  }, []);

  // 2. Capture location as soon as the draft exists
  const captureLocation = async () => {
    setLoc({ status: 'locating', fix: null, error: null });
    try {
      const fix = await getBestPosition({ timeoutMs: 20000, desiredAccuracy: 25 });
      setLoc({ status: 'ok', fix, error: null });
      setGeoBusy(true);
      const g = await reverseGeocode(fix.lat, fix.lng);
      setGeo(g);
      setGeoBusy(false);
      if (g) setForm((f) => ({ ...f, city: f.city || g.city, state: f.state || (INDIAN_STATES.includes(g.state) ? g.state : f.state) }));
    } catch (e) {
      setLoc({ status: 'error', fix: null, error: e.message });
      logError(e.kind || 'location_error', e.message);
    }
  };
  useEffect(() => { if (visit && loc.status === 'idle') captureLocation(); /* eslint-disable-next-line */ }, [visit]);

  // Keep a live GPS fix while the camera is open so the photo gets a fresh location
  useEffect(() => {
    if (!camOpen) return undefined;
    liveFix.current = null;
    return watchLocation((fix) => {
      if (!liveFix.current || fix.accuracy <= liveFix.current.accuracy || Date.now() - Date.parse(liveFix.current.timestamp) > 10000) liveFix.current = fix;
    });
  }, [camOpen]);

  // 3. Photo capture → GPS lock → watermark → fingerprints
  const onCapture = async (canvas) => {
    setCapturing(true);
    setCamError(null);
    const capturedAt = new Date();
    try {
      let fix = liveFix.current;
      if (!fix || Date.now() - Date.parse(fix.timestamp) > 30000) {
        fix = await getBestPosition({ timeoutMs: 12000, desiredAccuracy: 30 });
      }
      let g = geo;
      if (!g || !loc.fix || distanceM(fix, loc.fix) > 150) g = (await reverseGeocode(fix.lat, fix.lng)) || geo;

      const wm = watermark(canvas, {
        name: profile.full_name, employeeId: profile.employee_id, visitCode: visit.visit_code,
        dateTime: fmtDateTimeSec(capturedAt.toISOString()), lat: fix.lat, lng: fix.lng, accuracy: fix.accuracy,
        address: g?.address,
      });
      const [origBlob, wmBlob] = await Promise.all([canvasToBlob(canvas, 0.92), canvasToBlob(wm, 0.88)]);
      const [sha, dhash] = [await sha256Hex(origBlob), dHashHex(canvas)];
      if (photo?.previewUrl) URL.revokeObjectURL(photo.previewUrl);
      setPhoto({
        previewUrl: URL.createObjectURL(wmBlob), wmBlob, origBlob, sha, dhash, fix, geo: g,
        capturedAt: capturedAt.toISOString(), width: canvas.width, height: canvas.height,
      });
      if (g) setForm((f) => ({ ...f, city: f.city || g.city, state: f.state || (INDIAN_STATES.includes(g.state) ? g.state : f.state) }));
      setCamOpen(false);
    } catch (e) {
      const msg = e.kind ? `Photo not saved – a live location is required with every photo. ${e.message}` : `Could not process photo: ${e.message}`;
      setCamError(msg);
      logError(e.kind || 'photo_error', e.message);
    } finally {
      setCapturing(false);
    }
  };

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const missing = ['centre_name', 'doctor_name', 'city', 'state', 'visit_type', 'purpose'].filter((k) => !form[k].trim());
  const canSubmit = visit && loc.fix && photo && missing.length === 0 && !submitting;

  // 4. Upload original + watermarked photo, then submit to the server for checks
  const submit = async () => {
    setSubmitting(true);
    setSubmitError(null);
    try {
      const nonce = crypto.randomUUID().slice(0, 8);
      const base = `${user.id}/${visit.id}/${nonce}`;
      const up = async (path, blob) => {
        const { error } = await supabase.storage.from(PHOTO_BUCKET).upload(path, blob, { contentType: 'image/jpeg', upsert: false });
        if (error) throw error;
      };
      await up(`${base}-original.jpg`, photo.origBlob);
      await up(`${base}-watermarked.jpg`, photo.wmBlob);

      const p = {
        ...form,
        latitude: photo.fix.lat, longitude: photo.fix.lng, gps_accuracy: photo.fix.accuracy, gps_time: photo.fix.timestamp,
        start_latitude: loc.fix.lat, start_longitude: loc.fix.lng, start_accuracy: loc.fix.accuracy, start_gps_time: loc.fix.timestamp,
        address: photo.geo?.address || null, geo_city: photo.geo?.city || null, geo_state: photo.geo?.state || null,
        photo_path: `${base}-watermarked.jpg`, original_photo_path: `${base}-original.jpg`,
        photo_sha256: photo.sha, photo_dhash: photo.dhash, photo_captured_at: photo.capturedAt,
        photo_width: photo.width, photo_height: photo.height,
      };
      const { data, error } = await supabase.rpc('submit_visit', { p_visit_id: visit.id, p });
      if (error) throw error;
      setResult(data);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (e) {
      setSubmitError(errMsg(e));
    } finally {
      setSubmitting(false);
    }
  };

  // ---------- render ----------
  if (startError) return <Alert className="mx-auto max-w-xl">Could not start a visit: {startError}</Alert>;
  if (!visit) return <Spinner label="Opening visit form…" />;

  if (result) {
    return (
      <div className="mx-auto max-w-xl space-y-4">
        <div className="card p-6 text-center">
          <CheckCircle2 className="mx-auto h-14 w-14 text-teal-600" />
          <h1 className="mt-3 text-xl font-bold text-navy-900">Visit submitted</h1>
          <p className="mt-1 text-sm text-slate-500">Visit ID <span className="font-semibold text-navy-800">{result.visit_code}</span></p>
          <div className="mt-3"><StatusBadge status={result.status} /></div>
          <p className="mt-3 text-xs text-slate-500">Recorded on the server at {fmtDateTimeSec(result.submitted_at)}.</p>
          {photo && <img src={photo.previewUrl} alt="Submitted visit" className="mt-4 w-full rounded-lg" />}
          <div className="mt-5 grid grid-cols-2 gap-3">
            <Link to="/visits" className="btn-outline">My visits</Link>
            <button className="btn-teal" onClick={() => window.location.reload()}>New visit</button>
          </div>
        </div>
      </div>
    );
  }

  const lowAcc = loc.fix && loc.fix.accuracy > ACCURACY_WARN_M;

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-navy-900">New Visit</h1>
          <p className="text-sm text-slate-500">{profile.full_name} · {profile.employee_id || 'No employee ID'}</p>
        </div>
        <div className="text-right">
          <div className="text-[11px] font-semibold uppercase text-slate-400">Visit ID</div>
          <div className="font-mono text-sm font-semibold text-navy-800">{visit.visit_code}</div>
        </div>
      </div>

      {/* STEP 1 – LOCATION */}
      <Step n={1} title="Live location" icon={MapPin} done={loc.status === 'ok'} active={loc.status !== 'ok'}>
        {loc.status === 'locating' && (
          <div className="flex items-center gap-3 text-sm text-slate-600">
            <Loader2 className="h-5 w-5 animate-spin text-teal-600" />
            Getting your GPS location… allow location access if your phone asks.
          </div>
        )}
        {loc.status === 'error' && (
          <div className="space-y-3">
            <Alert>{loc.error}</Alert>
            <p className="text-xs text-slate-500">A visit cannot be submitted without a live device location.</p>
            <button className="btn-teal" onClick={captureLocation}><RefreshCw className="h-4 w-4" /> Try again</button>
          </div>
        )}
        {loc.status === 'ok' && (
          <div className="space-y-3">
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
              <div><dt className="label">Coordinates</dt><dd className="font-mono text-navy-900">{fmtCoord(loc.fix.lat, loc.fix.lng)}</dd></div>
              <div><dt className="label">Accuracy</dt><dd className={lowAcc ? 'font-semibold text-amber-700' : 'text-navy-900'}>±{Math.round(loc.fix.accuracy)} m</dd></div>
              <div className="col-span-2"><dt className="label">Address</dt>
                <dd className="text-slate-700">{geoBusy ? 'Looking up address…' : geo?.address || 'Address lookup unavailable (location still recorded)'}</dd></div>
              <div><dt className="label">Device fix time</dt><dd className="text-slate-700">{fmtDateTimeSec(loc.fix.timestamp)}</dd></div>
              <div className="flex items-end">
                <a href={mapsLink(loc.fix.lat, loc.fix.lng)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sm font-medium text-teal-700 hover:underline">
                  Open in Google Maps <ExternalLink className="h-3.5 w-3.5" /></a>
              </div>
            </dl>
            {lowAcc && <Alert tone="warn"><AlertTriangle className="mr-1 inline h-4 w-4" />Low GPS accuracy. Step outside or near a window and tap Recapture – low-accuracy visits are sent for manager review.</Alert>}
            <MiniMap lat={loc.fix.lat} lng={loc.fix.lng} accuracy={loc.fix.accuracy} height={180} />
            <button className="btn-outline" onClick={captureLocation}><RefreshCw className="h-4 w-4" /> Recapture location</button>
          </div>
        )}
      </Step>

      {/* STEP 2 – PHOTO */}
      <Step n={2} title="Visit photograph" icon={Camera} done={Boolean(photo)} active={loc.status === 'ok' && !photo}>
        {camError && <Alert className="mb-3">{camError}</Alert>}
        {camOpen ? (
          <CameraCapture busy={capturing} onCapture={onCapture} onCancel={() => setCamOpen(false)}
            onError={(kind, msg) => logError(kind, msg)} />
        ) : photo ? (
          <div className="space-y-3">
            <img src={photo.previewUrl} alt="Captured visit" className="w-full rounded-lg border border-slate-200" />
            <p className="text-xs text-slate-500">
              Photo GPS: {fmtCoord(photo.fix.lat, photo.fix.lng)} (±{Math.round(photo.fix.accuracy)} m) · {fmtDateTimeSec(photo.capturedAt)}
            </p>
            <button className="btn-outline" onClick={() => setCamOpen(true)}><Camera className="h-4 w-4" /> Retake photo</button>
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-sm text-slate-600">Take a live photo at the centre (signboard, reception or meeting). Gallery uploads are not allowed.</p>
            <button className="btn-teal w-full py-3" disabled={loc.status !== 'ok'} onClick={() => setCamOpen(true)}>
              <Camera className="h-5 w-5" /> Open camera
            </button>
            {loc.status !== 'ok' && <p className="text-xs text-slate-500">Capture your location first.</p>}
          </div>
        )}
      </Step>

      {/* STEP 3 – DETAILS */}
      <Step n={3} title="Visit details" icon={ClipboardList} done={missing.length === 0} active={Boolean(photo) && missing.length > 0}>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2"><Field label="Centre / Hospital / Clinic name *"><input className="input" value={form.centre_name} onChange={set('centre_name')} /></Field></div>
          <Field label="Doctor name *"><input className="input" value={form.doctor_name} onChange={set('doctor_name')} /></Field>
          <Field label="Contact person (optional)"><input className="input" value={form.contact_person} onChange={set('contact_person')} /></Field>
          <Field label="City *"><input className="input" value={form.city} onChange={set('city')} /></Field>
          <Field label="State *">
            <select className="input" value={form.state} onChange={set('state')}>
              <option value="">Select state</option>
              {INDIAN_STATES.map((s) => <option key={s}>{s}</option>)}
            </select>
          </Field>
          <Field label="Visit type *">
            <select className="input" value={form.visit_type} onChange={set('visit_type')}>
              <option value="">Select type</option>
              {VISIT_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
          </Field>
          <Field label="Purpose of visit *">
            <input className="input" list="purposes" value={form.purpose} onChange={set('purpose')} placeholder="Choose or type" />
            <datalist id="purposes">{PURPOSES.map((p) => <option key={p} value={p} />)}</datalist>
          </Field>
          <div className="sm:col-span-2"><Field label="Visit remarks"><textarea className="input min-h-[80px]" value={form.remarks} onChange={set('remarks')} /></Field></div>
        </div>
      </Step>

      {submitError && <Alert>{submitError}</Alert>}
      <div className="sticky bottom-16 z-10 -mx-3 bg-slate-50/95 px-3 pb-2 pt-2 backdrop-blur sm:bottom-0 sm:mx-0 sm:px-0">
        <button className="btn-primary w-full py-3.5 text-base shadow-lg" disabled={!canSubmit} onClick={submit}>
          {submitting ? <><Loader2 className="h-5 w-5 animate-spin" /> Uploading & verifying…</> : <><Send className="h-5 w-5" /> Submit visit</>}
        </button>
        {!canSubmit && !submitting && (
          <p className="mt-1.5 text-center text-xs text-slate-500">
            {!loc.fix ? 'Waiting for live location' : !photo ? 'Take the visit photo' : `Fill in: ${missing.map((m) => m.replace('_', ' ')).join(', ')}`}
          </p>
        )}
      </div>
    </div>
  );
}
