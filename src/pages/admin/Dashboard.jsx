import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarCheck, CalendarDays, Users, Building2, Stethoscope, Repeat, AlertTriangle, ShieldAlert } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts';
import { supabase, errMsg } from '../../lib/supabase';
import { fmtDate, fmtDateTime } from '../../lib/format';
import { Alert, KpiCard, Spinner, StatusBadge, Empty } from '../../components/ui';

export default function Dashboard() {
  const [kpi, setKpi] = useState(null);
  const [stats, setStats] = useState(null);
  const [flagged, setFlagged] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    (async () => {
      try {
        const [k, s, f] = await Promise.all([
          supabase.rpc('admin_kpis'),
          supabase.from('salesperson_stats').select('*').order('total_visits', { ascending: false }),
          supabase.from('visits').select('id,visit_code,salesperson_name,centre_name,city,submitted_at,status,flags')
            .in('status', ['needs_review', 'suspicious']).order('submitted_at', { ascending: false }).limit(8),
        ]);
        for (const r of [k, s, f]) if (r.error) throw r.error;
        setKpi(k.data); setStats(s.data); setFlagged(f.data);
      } catch (e) { setError(errMsg(e)); }
    })();
  }, []);

  if (error) return <Alert>{error}</Alert>;
  if (!kpi) return <Spinner label="Loading dashboard…" />;

  const month = new Intl.DateTimeFormat('en-IN', { month: 'long', timeZone: 'Asia/Kolkata' }).format(new Date());
  const daily = kpi.daily.map((d) => ({ ...d, label: fmtDate(d.date).slice(0, 6) }));

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-navy-900">Dashboard</h1>
        <p className="text-sm text-slate-500">Field activity overview · India Standard Time</p>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard label="Visits today" value={kpi.visits_today} icon={CalendarCheck} tone="teal" />
        <KpiCard label="Visits this month" value={kpi.visits_month} sub={month} icon={CalendarDays} />
        <KpiCard label="Salespeople active" value={kpi.active_salespeople} sub={`${kpi.reporting_month} reported visits this month`} icon={Users} />
        <KpiCard label="New centres" value={kpi.new_centres_month} sub={`${month}`} icon={Building2} tone="teal" />
        <KpiCard label="Doctor visits" value={kpi.doctor_visits_month} sub={`${month}`} icon={Stethoscope} />
        <KpiCard label="Follow-up visits" value={kpi.followups_month} sub={`${month}`} icon={Repeat} />
        <KpiCard label="Needs review" value={kpi.needs_review} sub="Awaiting manager decision" icon={AlertTriangle} tone="amber" />
        <KpiCard label="Suspicious" value={kpi.suspicious} sub="Multiple risk signals" icon={ShieldAlert} tone="red" />
      </div>

      <div className="grid gap-4 lg:grid-cols-5">
        <div className="card p-4 lg:col-span-3">
          <h2 className="mb-3 font-semibold text-navy-900">Visits – last 14 days</h2>
          <div className="h-64">
            <ResponsiveContainer>
              <BarChart data={daily} margin={{ left: -20, right: 8 }}>
                <CartesianGrid vertical={false} stroke="#eef2f7" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} tickLine={false} axisLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} tickLine={false} axisLine={false} />
                <Tooltip cursor={{ fill: '#f1f5f9' }} />
                <Bar dataKey="visits" name="Visits" fill="#0f8a83" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
        <div className="card lg:col-span-2">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
            <h2 className="font-semibold text-navy-900">Needs attention</h2>
            <Link to="/admin/visits" className="text-sm font-medium text-teal-700 hover:underline">All visits</Link>
          </div>
          {flagged.length === 0 ? <Empty title="Nothing to review" /> : (
            <ul className="divide-y divide-slate-100">
              {flagged.map((v) => (
                <li key={v.id}>
                  <Link to={`/admin/visits/${v.id}`} className="flex items-center justify-between gap-2 px-4 py-2.5 hover:bg-slate-50">
                    <div className="min-w-0">
                      <div className="truncate text-sm font-medium text-navy-900">{v.centre_name}</div>
                      <div className="truncate text-xs text-slate-500">{v.salesperson_name} · {fmtDateTime(v.submitted_at)} · {v.flags?.length || 0} flag(s)</div>
                    </div>
                    <StatusBadge status={v.status} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <div className="card overflow-hidden">
        <div className="border-b border-slate-100 px-4 py-3"><h2 className="font-semibold text-navy-900">Salesperson performance</h2></div>
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-100">
            <thead className="bg-slate-50"><tr>
              {['Salesperson', 'Employee ID', 'Total', 'New centres', 'Existing', 'Doctor visits', 'Last visit', 'Verification'].map((h) => <th key={h} className="th">{h}</th>)}
            </tr></thead>
            <tbody className="divide-y divide-slate-100">
              {stats.length === 0 && <tr><td colSpan={8}><Empty title="No salespeople yet">Add your team on the Team page.</Empty></td></tr>}
              {stats.map((s) => (
                <tr key={s.id} className="hover:bg-slate-50">
                  <td className="td font-medium text-navy-900">
                    <Link to={`/admin/visits?user=${s.id}`} className="hover:underline">{s.full_name}</Link>
                    {!s.is_active && <span className="ml-2 text-xs text-slate-400">(inactive)</span>}
                  </td>
                  <td className="td">{s.employee_id || '—'}</td>
                  <td className="td font-semibold">{s.total_visits}</td>
                  <td className="td">{s.new_centres}</td>
                  <td className="td">{s.existing_centres}</td>
                  <td className="td">{s.doctor_visits}</td>
                  <td className="td">{s.last_visit_at ? fmtDateTime(s.last_visit_at) : '—'}</td>
                  <td className="td">
                    <div className="flex gap-1.5 text-xs">
                      <span className="rounded bg-emerald-50 px-1.5 py-0.5 font-semibold text-emerald-700" title="Verified">{s.verified} ✓</span>
                      <span className="rounded bg-amber-50 px-1.5 py-0.5 font-semibold text-amber-700" title="Needs review">{s.needs_review} ?</span>
                      <span className="rounded bg-red-50 px-1.5 py-0.5 font-semibold text-red-700" title="Suspicious">{s.suspicious} !</span>
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 font-semibold text-slate-600" title="Rejected">{s.rejected} ✕</span>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
