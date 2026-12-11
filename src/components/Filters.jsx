import { STATUSES, VISIT_TYPES } from '../lib/constants';

export default function Filters({ value, onChange, people, show = ['person', 'from', 'to', 'city', 'status', 'type', 'search'] }) {
  const set = (k) => (e) => onChange({ ...value, [k]: e.target.value });
  const has = (k) => show.includes(k);
  return (
    <div className="grid grid-cols-2 gap-2.5 md:grid-cols-4 xl:grid-cols-7">
      {has('search') && (
        <div className="col-span-2 md:col-span-4 xl:col-span-1">
          <span className="label">Search</span>
          <input className="input" placeholder="Centre, doctor, visit ID" value={value.search || ''} onChange={set('search')} />
        </div>
      )}
      {has('person') && (
        <div className="col-span-2 md:col-span-1">
          <span className="label">Salesperson</span>
          <select className="input" value={value.userId || ''} onChange={set('userId')}>
            <option value="">All salespeople</option>
            {people.map((p) => <option key={p.id} value={p.id}>{p.full_name}{p.employee_id ? ` (${p.employee_id})` : ''}</option>)}
          </select>
        </div>
      )}
      {has('from') && <div><span className="label">From</span><input type="date" className="input" value={value.from || ''} onChange={set('from')} /></div>}
      {has('to') && <div><span className="label">To</span><input type="date" className="input" value={value.to || ''} onChange={set('to')} /></div>}
      {has('city') && <div><span className="label">City</span><input className="input" placeholder="Any" value={value.city || ''} onChange={set('city')} /></div>}
      {has('status') && (
        <div>
          <span className="label">Status</span>
          <select className="input" value={value.status || ''} onChange={set('status')}>
            <option value="">All submitted</option>
            {Object.entries(STATUSES).map(([k, s]) => <option key={k} value={k}>{k === 'draft' ? 'Incomplete / abandoned' : s.label}</option>)}
          </select>
        </div>
      )}
      {has('type') && (
        <div>
          <span className="label">Visit type</span>
          <select className="input" value={value.visitType || ''} onChange={set('visitType')}>
            <option value="">All types</option>
            {VISIT_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
          </select>
        </div>
      )}
    </div>
  );
}
