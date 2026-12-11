import { useEffect, useState } from 'react';
import { UserPlus, KeyRound, Pencil } from 'lucide-react';
import { supabase, errMsg } from '../../lib/supabase';
import { fmtDateTime } from '../../lib/format';
import { useAuth } from '../../lib/auth';
import { Alert, Field, Modal, Spinner } from '../../components/ui';

async function callAdmin(body) {
  const { data, error } = await supabase.functions.invoke('admin-users', { body });
  if (error) {
    let msg = error.message;
    try { msg = (await error.context.json()).error || msg; } catch { /* ignore */ }
    if (/Failed to send|not found|404/i.test(msg)) msg = 'The "admin-users" Edge Function is not deployed yet. See README → Step 4, or add the user in Supabase → Authentication → Users.';
    throw new Error(msg);
  }
  if (data?.error) throw new Error(data.error);
  return data;
}

const BLANK = { full_name: '', employee_id: '', email: '', phone: '', password: '', role: 'salesperson' };

export default function Team() {
  const { profile: me } = useAuth();
  const [people, setPeople] = useState(null);
  const [stats, setStats] = useState({});
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState(BLANK);
  const [editing, setEditing] = useState(null);
  const [pwFor, setPwFor] = useState(null);
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [modalErr, setModalErr] = useState(null);

  const load = async () => {
    const [p, s] = await Promise.all([
      supabase.from('profiles').select('*').order('role').order('full_name'),
      supabase.from('salesperson_stats').select('id,total_visits,last_visit_at'),
    ]);
    if (p.error) return setError(errMsg(p.error));
    setPeople(p.data);
    setStats(Object.fromEntries((s.data || []).map((x) => [x.id, x])));
  };
  useEffect(() => { load(); }, []);

  const run = async (fn, okMsg, close) => {
    setBusy(true); setModalErr(null);
    try { await fn(); setNotice(okMsg); close(); await load(); } catch (e) { setModalErr(errMsg(e)); }
    setBusy(false);
  };

  const create = () => run(() => callAdmin({ action: 'create', ...form }), `Login created for ${form.full_name}. Share the email and password with them.`, () => { setAdding(false); setForm(BLANK); });
  const saveEdit = () => run(async () => {
    const { error } = await supabase.from('profiles').update({
      full_name: editing.full_name.trim(), employee_id: editing.employee_id?.trim().toUpperCase() || null,
      phone: editing.phone || null, role: editing.role, is_active: editing.is_active,
    }).eq('id', editing.id);
    if (error) throw error;
  }, 'Profile updated.', () => setEditing(null));
  const setPassword = () => run(() => callAdmin({ action: 'set_password', user_id: pwFor.id, password: pw }), `Password reset for ${pwFor?.full_name}.`, () => { setPwFor(null); setPw(''); });

  const f = (k) => (e) => setForm((x) => ({ ...x, [k]: e.target.value }));
  const ef = (k) => (e) => setEditing((x) => ({ ...x, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-navy-900">Team</h1>
          <p className="text-sm text-slate-500">Create logins for salespeople and managers.</p>
        </div>
        <button className="btn-teal" onClick={() => { setAdding(true); setModalErr(null); }}><UserPlus className="h-4 w-4" /> Add person</button>
      </div>
      {error && <Alert>{error}</Alert>}
      {notice && <Alert tone="ok">{notice}</Alert>}

      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-100">
            <thead className="bg-slate-50"><tr>{['Name', 'Employee ID', 'Email', 'Role', 'Status', 'Visits', 'Last visit', ''].map((h) => <th key={h} className="th">{h}</th>)}</tr></thead>
            <tbody className="divide-y divide-slate-100">
              {!people && <tr><td colSpan={8}><Spinner /></td></tr>}
              {people?.map((p) => (
                <tr key={p.id} className="hover:bg-slate-50">
                  <td className="td font-medium text-navy-900">{p.full_name}{p.id === me.id && <span className="ml-1 text-xs text-slate-400">(you)</span>}</td>
                  <td className="td">{p.employee_id || '—'}</td>
                  <td className="td">{p.email}</td>
                  <td className="td">{p.role === 'admin' ? <span className="rounded bg-navy-50 px-2 py-0.5 text-xs font-semibold text-navy-700">Admin</span> : 'Salesperson'}</td>
                  <td className="td">{p.is_active ? <span className="text-emerald-700">Active</span> : <span className="text-slate-400">Deactivated</span>}</td>
                  <td className="td">{stats[p.id]?.total_visits ?? (p.role === 'admin' ? '—' : 0)}</td>
                  <td className="td">{stats[p.id]?.last_visit_at ? fmtDateTime(stats[p.id].last_visit_at) : '—'}</td>
                  <td className="td text-right">
                    <button className="rounded p-1.5 text-slate-500 hover:bg-slate-100" title="Edit" onClick={() => { setEditing({ ...p }); setModalErr(null); }}><Pencil className="h-4 w-4" /></button>
                    <button className="rounded p-1.5 text-slate-500 hover:bg-slate-100" title="Reset password" onClick={() => { setPwFor(p); setModalErr(null); }}><KeyRound className="h-4 w-4" /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <Modal open={adding} onClose={() => setAdding(false)} title="Add person">
        <div className="space-y-3">
          {modalErr && <Alert>{modalErr}</Alert>}
          <Field label="Full name *"><input className="input" value={form.full_name} onChange={f('full_name')} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Employee ID *"><input className="input" value={form.employee_id} onChange={f('employee_id')} /></Field>
            <Field label="Phone"><input className="input" value={form.phone} onChange={f('phone')} /></Field>
          </div>
          <Field label="Email (login) *"><input className="input" type="email" value={form.email} onChange={f('email')} /></Field>
          <Field label="Temporary password *" hint="At least 8 characters. Share it privately."><input className="input" value={form.password} onChange={f('password')} /></Field>
          <Field label="Role">
            <select className="input" value={form.role} onChange={f('role')}><option value="salesperson">Salesperson</option><option value="admin">Admin / Manager</option></select>
          </Field>
          <button className="btn-primary w-full" disabled={busy} onClick={create}>{busy ? 'Creating…' : 'Create login'}</button>
        </div>
      </Modal>

      <Modal open={Boolean(editing)} onClose={() => setEditing(null)} title="Edit person">
        {editing && (
          <div className="space-y-3">
            {modalErr && <Alert>{modalErr}</Alert>}
            <Field label="Full name"><input className="input" value={editing.full_name} onChange={ef('full_name')} /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Employee ID"><input className="input" value={editing.employee_id || ''} onChange={ef('employee_id')} /></Field>
              <Field label="Phone"><input className="input" value={editing.phone || ''} onChange={ef('phone')} /></Field>
            </div>
            <Field label="Role">
              <select className="input" value={editing.role} onChange={ef('role')} disabled={editing.id === me.id}>
                <option value="salesperson">Salesperson</option><option value="admin">Admin / Manager</option></select>
            </Field>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={editing.is_active} onChange={ef('is_active')} disabled={editing.id === me.id} /> Account active (can sign in and submit visits)
            </label>
            <button className="btn-primary w-full" disabled={busy} onClick={saveEdit}>{busy ? 'Saving…' : 'Save'}</button>
          </div>
        )}
      </Modal>

      <Modal open={Boolean(pwFor)} onClose={() => setPwFor(null)} title={`Reset password – ${pwFor?.full_name || ''}`}>
        <div className="space-y-3">
          {modalErr && <Alert>{modalErr}</Alert>}
          <Field label="New password" hint="At least 8 characters."><input className="input" value={pw} onChange={(e) => setPw(e.target.value)} /></Field>
          <button className="btn-primary w-full" disabled={busy || pw.length < 8} onClick={setPassword}>{busy ? 'Saving…' : 'Set password'}</button>
        </div>
      </Modal>
    </div>
  );
}
