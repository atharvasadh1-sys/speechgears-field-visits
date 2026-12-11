import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { PlusCircle, MapPin, ExternalLink } from 'lucide-react';
import { supabase, signPhotos, errMsg } from '../../lib/supabase';
import { useAuth } from '../../lib/auth';
import { fmtDate, fmtTime, fmtDateTimeSec, fmtCoord, istDateKey } from '../../lib/format';
import { visitTypeLabel } from '../../lib/constants';
import { Alert, Empty, Modal, Spinner, StatusBadge } from '../../components/ui';

export default function MyVisits() {
  const { profile } = useAuth();
  const [visits, setVisits] = useState(null);
  const [urls, setUrls] = useState({});
  const [error, setError] = useState(null);
  const [open, setOpen] = useState(null);

  useEffect(() => {
    (async () => {
      try {
        const { data, error } = await supabase.from('visits')
          .select('id,visit_code,status,submitted_at,centre_name,doctor_name,city,state,visit_type,purpose,remarks,latitude,longitude,gps_accuracy,maps_link,address,photo_path')
          .neq('status', 'draft').order('submitted_at', { ascending: false }).limit(200);
        if (error) throw error;
        setVisits(data);
        setUrls(await signPhotos(data.map((v) => v.photo_path)));
      } catch (e) { setError(errMsg(e)); }
    })();
  }, []);

  const today = istDateKey();
  const todayCount = visits?.filter((v) => istDateKey(v.submitted_at) === today).length ?? 0;

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="card flex items-center justify-between gap-4 bg-gradient-to-r from-navy-800 to-teal-700 p-5 text-white">
        <div>
          <div className="text-sm text-navy-100">Hello, {profile.full_name.split(' ')[0]}</div>
          <div className="mt-1 text-2xl font-bold">{todayCount} visit{todayCount === 1 ? '' : 's'} today</div>
          <div className="text-xs text-teal-100">{visits?.length ?? 0} recent visits on record</div>
        </div>
        <Link to="/visits/new" className="btn bg-white text-navy-800 hover:bg-teal-50"><PlusCircle className="h-5 w-5" /> New visit</Link>
      </div>

      {error && <Alert>{error}</Alert>}
      {!visits && !error && <Spinner label="Loading your visits…" />}
      {visits && visits.length === 0 && (
        <div className="card"><Empty title="No visits yet">Tap “New visit” when you reach a centre.</Empty></div>
      )}

      <div className="space-y-2.5">
        {visits?.map((v) => (
          <button key={v.id} onClick={() => setOpen(v)} className="card flex w-full items-center gap-3 p-3 text-left hover:border-teal-300">
            <div className="h-16 w-16 flex-none overflow-hidden rounded-lg bg-slate-100">
              {urls[v.photo_path] && <img src={urls[v.photo_path]} alt="" className="h-full w-full object-cover" />}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <div className="truncate font-semibold text-navy-900">{v.centre_name}</div>
                <StatusBadge status={v.status} />
              </div>
              <div className="truncate text-sm text-slate-600">{v.doctor_name} · {visitTypeLabel(v.visit_type)}</div>
              <div className="mt-0.5 flex items-center gap-1 text-xs text-slate-500">
                <MapPin className="h-3 w-3" /> {v.city} · {fmtDate(v.submitted_at)} {fmtTime(v.submitted_at)} · {v.visit_code}
              </div>
            </div>
          </button>
        ))}
      </div>

      <Modal open={Boolean(open)} onClose={() => setOpen(null)} title={open?.visit_code}>
        {open && (
          <div className="space-y-3 text-sm">
            {urls[open.photo_path] && <img src={urls[open.photo_path]} alt="" className="w-full rounded-lg" />}
            <div className="flex items-center justify-between"><span className="font-semibold text-navy-900">{open.centre_name}</span><StatusBadge status={open.status} /></div>
            <dl className="grid grid-cols-2 gap-2">
              <div><dt className="label">Doctor</dt><dd>{open.doctor_name}</dd></div>
              <div><dt className="label">Type</dt><dd>{visitTypeLabel(open.visit_type)}</dd></div>
              <div><dt className="label">City / State</dt><dd>{open.city}, {open.state}</dd></div>
              <div><dt className="label">Submitted</dt><dd>{fmtDateTimeSec(open.submitted_at)}</dd></div>
              <div><dt className="label">GPS</dt><dd className="font-mono text-xs">{fmtCoord(open.latitude, open.longitude)} ±{Math.round(open.gps_accuracy)} m</dd></div>
              <div><dt className="label">Purpose</dt><dd>{open.purpose}</dd></div>
              {open.remarks && <div className="col-span-2"><dt className="label">Remarks</dt><dd>{open.remarks}</dd></div>}
            </dl>
            <a href={open.maps_link} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium text-teal-700 hover:underline">
              Open in Google Maps <ExternalLink className="h-3.5 w-3.5" /></a>
          </div>
        )}
      </Modal>
    </div>
  );
}
