import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { MapContainer, TileLayer, CircleMarker, Popup, useMap } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import { signPhotos, errMsg } from '../../lib/supabase';
import { fetchAllVisits, fetchSalespeople } from '../../lib/queries';
import { daysAgoKey, istDateKey, fmtDateTime } from '../../lib/format';
import { STATUSES, visitTypeLabel } from '../../lib/constants';
import Filters from '../../components/Filters';
import { Alert, StatusBadge } from '../../components/ui';

function FitBounds({ points }) {
  const map = useMap();
  useEffect(() => {
    if (!points.length) return;
    if (points.length === 1) map.setView(points[0], 15);
    else map.fitBounds(points, { padding: [30, 30], maxZoom: 15 });
  }, [points, map]);
  return null;
}

function PinPopup({ v }) {
  const [url, setUrl] = useState(null);
  useEffect(() => { signPhotos([v.photo_path]).then((u) => setUrl(u[v.photo_path])).catch(() => {}); }, [v.photo_path]);
  return (
    <div className="w-56 space-y-1.5 text-sm">
      {url ? <img src={url} alt="" className="h-32 w-full rounded object-cover" /> : <div className="h-32 w-full animate-pulse rounded bg-slate-100" />}
      <div className="font-semibold text-navy-900">{v.centre_name}</div>
      <div className="text-slate-600">{v.salesperson_name} · {visitTypeLabel(v.visit_type)}</div>
      <div className="text-xs text-slate-500">{fmtDateTime(v.submitted_at)} · {v.visit_code}</div>
      <div className="flex items-center justify-between pt-1">
        <StatusBadge status={v.status} />
        <Link to={`/admin/visits/${v.id}`} className="text-xs font-semibold text-teal-700">Details →</Link>
      </div>
    </div>
  );
}

export default function MapView() {
  const [people, setPeople] = useState([]);
  const [filters, setFilters] = useState({ from: daysAgoKey(6), to: istDateKey() });
  const [visits, setVisits] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => { fetchSalespeople().then(setPeople).catch((e) => setError(errMsg(e))); }, []);
  const key = JSON.stringify(filters);
  useEffect(() => {
    let stale = false;
    setLoading(true);
    fetchAllVisits(filters, 'id,visit_code,salesperson_name,centre_name,visit_type,submitted_at,status,latitude,longitude,photo_path', 5000)
      .then((d) => { if (!stale) setVisits(d.filter((v) => v.latitude != null)); })
      .catch((e) => !stale && setError(errMsg(e)))
      .finally(() => !stale && setLoading(false));
    return () => { stale = true; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  const points = useMemo(() => visits.map((v) => [v.latitude, v.longitude]), [visits]);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold text-navy-900">Location tracking</h1>
        <p className="text-sm text-slate-500">{loading ? 'Loading…' : `${visits.length} visit location${visits.length === 1 ? '' : 's'}`} · tap a pin for the photo and details</p>
      </div>
      <div className="card p-3"><Filters value={filters} onChange={setFilters} people={people} show={['person', 'from', 'to', 'status']} /></div>
      {error && <Alert>{error}</Alert>}
      <div className="card overflow-hidden">
        <div className="h-[65vh] min-h-[420px]">
          <MapContainer center={[20.5937, 78.9629]} zoom={5} style={{ height: '100%', width: '100%' }}>
            <TileLayer attribution='&copy; OpenStreetMap contributors' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
            <FitBounds points={points} />
            {visits.map((v) => (
              <CircleMarker key={v.id} center={[v.latitude, v.longitude]} radius={8}
                pathOptions={{ color: '#ffffff', weight: 2, fillColor: STATUSES[v.status]?.dot || '#10274d', fillOpacity: 0.95 }}>
                <Popup><PinPopup v={v} /></Popup>
              </CircleMarker>
            ))}
          </MapContainer>
        </div>
        <div className="flex flex-wrap gap-4 border-t border-slate-100 px-4 py-2.5 text-xs text-slate-600">
          {['verified', 'needs_review', 'suspicious', 'rejected'].map((s) => (
            <span key={s} className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-full" style={{ background: STATUSES[s].dot }} />{STATUSES[s].label}</span>
          ))}
        </div>
      </div>
    </div>
  );
}
