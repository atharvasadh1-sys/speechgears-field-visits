import { supabase } from './supabase';
import { istDayStart, istNextDayStart } from './format';

export const VISIT_LIST_COLUMNS =
  'id,visit_code,user_id,salesperson_name,employee_id,status,submitted_at,centre_name,doctor_name,contact_person,city,state,visit_type,purpose,remarks,latitude,longitude,gps_accuracy,maps_link,address,photo_path,flags,risk_score';

/** Apply the shared admin filters to a visits query. */
export function applyVisitFilters(q, f = {}) {
  if (f.status === 'draft') q = q.eq('status', 'draft');
  else if (f.status) q = q.eq('status', f.status);
  else q = q.neq('status', 'draft');
  if (f.userId) q = q.eq('user_id', f.userId);
  if (f.from) q = q.gte(f.status === 'draft' ? 'form_opened_at' : 'submitted_at', istDayStart(f.from));
  if (f.to) q = q.lt(f.status === 'draft' ? 'form_opened_at' : 'submitted_at', istNextDayStart(f.to));
  if (f.city) q = q.ilike('city', `%${f.city.trim()}%`);
  if (f.visitType) q = q.eq('visit_type', f.visitType);
  if (f.search) {
    const s = f.search.replace(/[%,()]/g, ' ').trim();
    if (s) q = q.or(`centre_name.ilike.%${s}%,doctor_name.ilike.%${s}%,visit_code.ilike.%${s}%`);
  }
  return q;
}

/** Fetch every matching visit (paged in 1000-row chunks). */
export async function fetchAllVisits(filters, columns = '*', max = 20000) {
  const rows = [];
  for (let from = 0; from < max; from += 1000) {
    let q = supabase.from('visits').select(columns);
    q = applyVisitFilters(q, filters)
      .order(filters.status === 'draft' ? 'form_opened_at' : 'submitted_at', { ascending: false })
      .range(from, from + 999);
    const { data, error } = await q;
    if (error) throw error;
    rows.push(...data);
    if (data.length < 1000) break;
  }
  return rows;
}

export async function fetchSalespeople() {
  const { data, error } = await supabase
    .from('profiles').select('id,full_name,employee_id,is_active,role').order('full_name');
  if (error) throw error;
  return data.filter((p) => p.role === 'salesperson');
}
