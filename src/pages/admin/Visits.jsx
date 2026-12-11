import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { FileSpreadsheet, FileText, ChevronLeft, ChevronRight, ExternalLink } from 'lucide-react';
import { supabase, signPhotos, errMsg } from '../../lib/supabase';
import { applyVisitFilters, fetchSalespeople, VISIT_LIST_COLUMNS } from '../../lib/queries';
import { exportExcel, exportCsv } from '../../lib/export';
import { fmtDate, fmtTime, fmtCoord, fmtDateTime } from '../../lib/format';
import Filters from '../../components/Filters';
import { Alert, Empty, Spinner, StatusBadge } from '../../components/ui';

const PAGE = 25;

export default function Visits() {
  const [params] = useSearchParams();
  const [people, setPeople] = useState([]);
  const [filters, setFilters] = useState({ userId: params.get('user') || '', status: params.get('status') || '' });
  const [page, setPage] = useState(0);
  const [rows, setRows] = useState(null);
  const [count, setCount] = useState(0);
  const [urls, setUrls] = useState({});
  const [error, setError] = useState(null);
  const [exporting, setExporting] = useState(null);
  const [notice, setNotice] = useState(null);

  useEffect(() => { fetchSalespeople().then(setPeople).catch((e) => setError(errMsg(e))); }, []);
  const key = useMemo(() => JSON.stringify(filters), [filters]);
  useEffect(() => { setPage(0); }, [key]);

  useEffect(() => {
    let stale = false;
    const t = setTimeout(async () => {
      setRows(null);
      try {
        const draft = filters.status === 'draft';
        let q = supabase.from('visits').select(VISIT_LIST_COLUMNS + ',form_opened_at,capture_errors', { count: 'exact' });
        q = applyVisitFilters(q, filters).order(draft ? 'form_opened_at' : 'submitted_at', { ascending: false }).range(page * PAGE, page * PAGE + PAGE - 1);
        const { data, error, count } = await q;
        if (error) throw error;
        if (stale) return;
        setRows(data); setCount(count || 0);
        const u = await signPhotos(data.map((v) => v.photo_path));
        if (!stale) setUrls(u);
      } catch (e) { if (!stale) setError(errMsg(e)); }
    }, 250);
    return () => { stale = true; clearTimeout(t); };
  }, [key, page]); // eslint-disable-line react-hooks/exhaustive-deps

  const doExport = async (kind) => {
    setExporting(kind); setNotice(null); setError(null);
    try {
      const n = await (kind === 'xlsx' ? exportExcel(filters) : exportCsv(filters));
      setNotice(`Exported ${n} visit${n === 1 ? '' : 's'}. Photo links in the file are valid for 7 days.`);
    } catch (e) { setError(errMsg(e)); }
    setExporting(null);
  };

  const pages = Math.max(1, Math.ceil(count / PAGE));
  const draft = filters.status === 'draft';

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-navy-900">Visit history</h1>
          <p className="text-sm text-slate-500">{count} visit{count === 1 ? '' : 's'} match the filters</p>
        </div>
        <div className="flex gap-2">
          <button className="btn-teal" disabled={Boolean(exporting) || draft} onClick={() => doExport('xlsx')}>
            <FileSpreadsheet className="h-4 w-4" /> {exporting === 'xlsx' ? 'Preparing…' : 'Export Excel'}</button>
          <button className="btn-outline" disabled={Boolean(exporting) || draft} onClick={() => doExport('csv')}>
            <FileText className="h-4 w-4" /> {exporting === 'csv' ? 'Preparing…' : 'CSV'}</button>
        </div>
      </div>

      <div className="card p-3"><Filters value={filters} onChange={setFilters} people={people} /></div>
      {error && <Alert>{error}</Alert>}
      {notice && <Alert tone="ok">{notice}</Alert>}
      {draft && <Alert tone="info">Incomplete visits were opened but never submitted – useful for spotting repeated location/camera errors.</Alert>}

      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-100">
            <thead className="bg-slate-50"><tr>
              {['Photo', 'Visit ID', 'Salesperson', 'Centre', 'Doctor', 'City', 'Date', 'Time', 'GPS location', 'Status'].map((h) => <th key={h} className="th">{h}</th>)}
            </tr></thead>
            <tbody className="divide-y divide-slate-100">
              {!rows && <tr><td colSpan={10}><Spinner label="Loading visits…" /></td></tr>}
              {rows?.length === 0 && <tr><td colSpan={10}><Empty title="No visits found">Try widening the filters.</Empty></td></tr>}
              {rows?.map((v) => (
                <tr key={v.id} className="hover:bg-slate-50">
                  <td className="td">
                    <Link to={`/admin/visits/${v.id}`} className="block h-11 w-11 overflow-hidden rounded-md bg-slate-100">
                      {urls[v.photo_path] && <img src={urls[v.photo_path]} alt="" className="h-full w-full object-cover" />}
                    </Link>
                  </td>
                  <td className="td font-mono text-xs"><Link to={`/admin/visits/${v.id}`} className="font-semibold text-navy-800 hover:underline">{v.visit_code}</Link></td>
                  <td className="td"><div className="font-medium text-navy-900">{v.salesperson_name}</div><div className="text-xs text-slate-500">{v.employee_id}</div></td>
                  <td className="td max-w-[220px] truncate">{v.centre_name || '—'}</td>
                  <td className="td">{v.doctor_name || '—'}</td>
                  <td className="td">{v.city || '—'}</td>
                  <td className="td">{fmtDate(v.submitted_at || v.form_opened_at)}</td>
                  <td className="td">{fmtTime(v.submitted_at || v.form_opened_at)}</td>
                  <td className="td">
                    {v.latitude != null ? (
                      <a href={v.maps_link} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-mono text-xs text-teal-700 hover:underline">
                        {fmtCoord(v.latitude, v.longitude)} <ExternalLink className="h-3 w-3" /></a>
                    ) : <span className="text-xs text-slate-400">{draft ? `${v.capture_errors?.length || 0} error(s)` : '—'}</span>}
                    {v.gps_accuracy != null && <div className={`text-xs ${v.gps_accuracy > 100 ? 'text-amber-700' : 'text-slate-500'}`}>±{Math.round(v.gps_accuracy)} m</div>}
                  </td>
                  <td className="td">
                    <StatusBadge status={v.status} />
                    {v.flags?.length > 0 && <div className="mt-0.5 text-xs text-slate-500">{v.flags.filter((f) => f.severity !== 'info').length} flag(s)</div>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="flex items-center justify-between border-t border-slate-100 px-4 py-2.5 text-sm text-slate-600">
          <span>Page {page + 1} of {pages}</span>
          <div className="flex gap-2">
            <button className="btn-outline px-2.5 py-1.5" disabled={page === 0} onClick={() => setPage((p) => p - 1)}><ChevronLeft className="h-4 w-4" /></button>
            <button className="btn-outline px-2.5 py-1.5" disabled={page + 1 >= pages} onClick={() => setPage((p) => p + 1)}><ChevronRight className="h-4 w-4" /></button>
          </div>
        </div>
      </div>
      <p className="text-xs text-slate-400">Times are India Standard Time and come from the server. Last refreshed {fmtDateTime(new Date().toISOString())}.</p>
    </div>
  );
}
