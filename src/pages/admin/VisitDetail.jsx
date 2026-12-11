import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, ExternalLink, Info, ShieldCheck } from 'lucide-react';
import { supabase, signPhotos, errMsg } from '../../lib/supabase';
import { fmtDateTimeSec, fmtCoord } from '../../lib/format';
import { visitTypeLabel, REVIEW_STATUSES, STATUSES } from '../../lib/constants';
import MiniMap from '../../components/MiniMap';
import { Alert, SeverityTag, Spinner, StatusBadge } from '../../components/ui';

function Row({ label, children }) {
  return (
    <div className="grid grid-cols-3 gap-2 py-2 text-sm">
      <dt className="text-slate-500">{label}</dt>
      <dd className="col-span-2 break-words text-navy-900">{children ?? '—'}</dd>
    </div>
  );
}

export default function VisitDetail() {
  const { id } = useParams();
  const [v, setV] = useState(null);
  const [urls, setUrls] = useState({});
  const [reviews, setReviews] = useState([]);
  const [showOriginal, setShowOriginal] = useState(false);
  const [error, setError] = useState(null);
  const [decision, setDecision] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(null);

  const load = async () => {
    try {
      const { data, error } = await supabase.from('visits').select('*').eq('id', id).single();
      if (error) throw error;
      setV(data);
      setDecision(data.status === 'draft' ? '' : data.status);
      setUrls(await signPhotos([data.photo_path, data.original_photo_path]));
      const r = await supabase.from('visit_reviews').select('*, reviewer:profiles!visit_reviews_reviewer_id_fkey(full_name)')
        .eq('visit_id', id).order('created_at', { ascending: false });
      if (!r.error) setReviews(r.data);
    } catch (e) { setError(errMsg(e)); }
  };
  useEffect(() => { load(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  const saveReview = async () => {
    setSaving(true); setSaved(null); setError(null);
    const { error } = await supabase.rpc('review_visit', { p_visit_id: id, p_status: decision, p_note: note });
    if (error) setError(errMsg(error));
    else { setSaved('Decision saved.'); setNote(''); await load(); }
    setSaving(false);
  };

  if (error && !v) return <Alert>{error}</Alert>;
  if (!v) return <Spinner label="Loading visit…" />;

  const photoUrl = showOriginal ? urls[v.original_photo_path] : urls[v.photo_path];
  const visibleFlags = v.flags || [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link to="/admin/visits" className="btn-outline px-2.5 py-2"><ArrowLeft className="h-4 w-4" /></Link>
          <div>
            <h1 className="font-mono text-lg font-bold text-navy-900">{v.visit_code}</h1>
            <p className="text-sm text-slate-500">{v.salesperson_name} · {v.employee_id || 'no employee ID'}</p>
          </div>
        </div>
        <StatusBadge status={v.status} />
      </div>

      <div className="grid gap-4 lg:grid-cols-5">
        {/* Photo inspection */}
        <div className="space-y-3 lg:col-span-3">
          <div className="card overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-100 px-4 py-2.5">
              <h2 className="font-semibold text-navy-900">Photograph</h2>
              <div className="flex rounded-lg bg-slate-100 p-0.5 text-xs font-semibold">
                <button className={`rounded-md px-2.5 py-1 ${!showOriginal ? 'bg-white shadow text-navy-900' : 'text-slate-500'}`} onClick={() => setShowOriginal(false)}>Watermarked</button>
                <button className={`rounded-md px-2.5 py-1 ${showOriginal ? 'bg-white shadow text-navy-900' : 'text-slate-500'}`} onClick={() => setShowOriginal(true)}>Original</button>
              </div>
            </div>
            {photoUrl ? (
              <a href={photoUrl} target="_blank" rel="noreferrer"><img src={photoUrl} alt="Visit" className="w-full bg-slate-900" /></a>
            ) : <div className="p-10 text-center text-sm text-slate-400">{v.status === 'draft' ? 'No photo – visit was never submitted.' : 'Photo unavailable'}</div>}
            {v.photo_sha256 && (
              <div className="space-y-0.5 border-t border-slate-100 px-4 py-2 font-mono text-[11px] text-slate-500">
                <div>SHA-256: {v.photo_sha256}</div>
                <div>Perceptual hash: {v.photo_dhash} · {v.photo_width}×{v.photo_height}px</div>
              </div>
            )}
          </div>

          <div className="card p-4">
            <h2 className="mb-2 font-semibold text-navy-900">Automated checks</h2>
            {visibleFlags.length === 0 ? (
              <p className="flex items-center gap-2 text-sm text-emerald-700"><ShieldCheck className="h-4 w-4" /> {v.status === 'draft' ? 'Not evaluated (never submitted).' : 'No risk signals detected.'}</p>
            ) : (
              <ul className="space-y-2">
                {visibleFlags.map((f, i) => (
                  <li key={i} className="flex items-start gap-2 text-sm">
                    <SeverityTag severity={f.severity} /><span className="text-slate-700">{f.message}</span>
                  </li>
                ))}
              </ul>
            )}
            {v.capture_errors?.length > 0 && (
              <details className="mt-3 text-sm">
                <summary className="cursor-pointer font-medium text-slate-600">Capture errors ({v.capture_errors.length})</summary>
                <ul className="mt-1 space-y-1 text-xs text-slate-500">
                  {v.capture_errors.map((e, i) => <li key={i}>{fmtDateTimeSec(e.at)} · <b>{e.kind}</b> · {e.message}</li>)}
                </ul>
              </details>
            )}
            <p className="mt-3 flex gap-2 rounded-lg bg-slate-50 p-2.5 text-xs text-slate-500">
              <Info className="h-4 w-4 flex-none" />
              Coordinates are what the salesperson's device reported to the browser. They show where the device said it was, which is strong evidence but not independent proof of physical presence – mock-location apps and emulators can fake device GPS. Use these signals to decide, not as an automatic verdict.
            </p>
          </div>
        </div>

        {/* Details + review */}
        <div className="space-y-4 lg:col-span-2">
          <div className="card p-4">
            <h2 className="mb-1 font-semibold text-navy-900">Visit details</h2>
            <dl className="divide-y divide-slate-100">
              <Row label="Centre">{v.centre_name}</Row>
              <Row label="Doctor">{v.doctor_name}</Row>
              <Row label="Contact person">{v.contact_person}</Row>
              <Row label="City / State">{v.city ? `${v.city}, ${v.state}` : null}</Row>
              <Row label="Visit type">{visitTypeLabel(v.visit_type)}</Row>
              <Row label="Purpose">{v.purpose}</Row>
              <Row label="Remarks">{v.remarks}</Row>
            </dl>
          </div>

          <div className="card p-4">
            <h2 className="mb-1 font-semibold text-navy-900">Location & time evidence</h2>
            <dl className="divide-y divide-slate-100">
              <Row label="Photo GPS">{v.latitude != null && <span className="font-mono text-xs">{fmtCoord(v.latitude, v.longitude)}</span>}</Row>
              <Row label="Accuracy">{v.gps_accuracy != null && <span className={v.gps_accuracy > 100 ? 'font-semibold text-amber-700' : ''}>±{Math.round(v.gps_accuracy)} m</span>}</Row>
              <Row label="GPS address">{v.address}</Row>
              <Row label="Form-open GPS">{v.start_latitude != null && <span className="font-mono text-xs">{fmtCoord(v.start_latitude, v.start_longitude)} (±{Math.round(v.start_accuracy)} m)</span>}</Row>
              <Row label="Form opened (server)">{fmtDateTimeSec(v.form_opened_at)}</Row>
              <Row label="Photo taken (device)">{v.photo_captured_at && fmtDateTimeSec(v.photo_captured_at)}</Row>
              <Row label="GPS fix (device)">{v.gps_time && fmtDateTimeSec(v.gps_time)}</Row>
              <Row label="Submitted (server)">{v.submitted_at && fmtDateTimeSec(v.submitted_at)}</Row>
              <Row label="Device">{v.device_info?.ua && <span className="text-xs text-slate-500">{v.device_info.ua}</span>}</Row>
            </dl>
            {v.latitude != null && (
              <div className="mt-3 space-y-2">
                <MiniMap lat={v.latitude} lng={v.longitude} accuracy={v.gps_accuracy} />
                <a href={v.maps_link} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sm font-medium text-teal-700 hover:underline">
                  Open in Google Maps <ExternalLink className="h-3.5 w-3.5" /></a>
              </div>
            )}
          </div>

          {v.status !== 'draft' && (
            <div className="card p-4">
              <h2 className="mb-3 font-semibold text-navy-900">Manager review</h2>
              {error && <Alert className="mb-3">{error}</Alert>}
              {saved && <Alert tone="ok" className="mb-3">{saved}</Alert>}
              <div className="grid grid-cols-2 gap-2">
                {REVIEW_STATUSES.map((s) => (
                  <button key={s} onClick={() => setDecision(s)}
                    className={`rounded-lg border px-3 py-2 text-sm font-semibold ${decision === s ? 'border-navy-800 bg-navy-800 text-white' : 'border-slate-200 text-slate-700 hover:bg-slate-50'}`}>
                    {STATUSES[s].label}
                  </button>
                ))}
              </div>
              <textarea className="input mt-3 min-h-[70px]" placeholder="Note (e.g. called the clinic and confirmed the visit)" value={note} onChange={(e) => setNote(e.target.value)} />
              <button className="btn-primary mt-3 w-full" disabled={saving || !decision} onClick={saveReview}>{saving ? 'Saving…' : 'Save decision'}</button>
              {v.auto_status && <p className="mt-2 text-xs text-slate-500">Automated result: {STATUSES[v.auto_status]?.label} (risk score {v.risk_score})</p>}
              {reviews.length > 0 && (
                <ul className="mt-3 space-y-2 border-t border-slate-100 pt-3 text-xs text-slate-600">
                  {reviews.map((r) => (
                    <li key={r.id}>
                      <b>{r.reviewer?.full_name || 'Admin'}</b> changed {STATUSES[r.old_status]?.label} → <b>{STATUSES[r.new_status]?.label}</b> · {fmtDateTimeSec(r.created_at)}
                      {r.note && <div className="text-slate-500">“{r.note}”</div>}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
