// Supabase Edge Function: admin-users
// Lets a signed-in ADMIN create salesperson/admin logins and reset passwords
// from the Team page. Uses the service-role key, which never reaches the browser.
//
// Deploy:  supabase functions deploy admin-users
// (SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY are provided
//  automatically by Supabase to every Edge Function.)
import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const url = Deno.env.get('SUPABASE_URL')!;
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

    // 1. Who is calling?
    const caller = createClient(url, anonKey, {
      global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
    });
    const { data: { user } } = await caller.auth.getUser();
    if (!user) return json({ error: 'Not signed in' }, 401);

    const admin = createClient(url, serviceKey, { auth: { persistSession: false } });
    const { data: me } = await admin.from('profiles').select('role,is_active').eq('id', user.id).single();
    if (!me || me.role !== 'admin' || !me.is_active) return json({ error: 'Admins only' }, 403);

    const body = await req.json();

    if (body.action === 'create') {
      const email = String(body.email ?? '').trim().toLowerCase();
      const password = String(body.password ?? '');
      const full_name = String(body.full_name ?? '').trim();
      const employee_id = String(body.employee_id ?? '').trim().toUpperCase();
      const role = body.role === 'admin' ? 'admin' : 'salesperson';
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json({ error: 'Enter a valid email' }, 400);
      if (password.length < 8) return json({ error: 'Password must be at least 8 characters' }, 400);
      if (!full_name) return json({ error: 'Full name is required' }, 400);
      if (!employee_id) return json({ error: 'Employee ID is required' }, 400);

      const { data: clash } = await admin.from('profiles').select('id').eq('employee_id', employee_id).maybeSingle();
      if (clash) return json({ error: `Employee ID ${employee_id} is already in use` }, 409);

      const { data, error } = await admin.auth.admin.createUser({
        email, password, email_confirm: true,
        user_metadata: { full_name, employee_id, phone: body.phone ?? null },
        app_metadata: { role },
      });
      if (error) return json({ error: error.message }, 400);
      return json({ id: data.user?.id });
    }

    if (body.action === 'set_password') {
      const password = String(body.password ?? '');
      if (password.length < 8) return json({ error: 'Password must be at least 8 characters' }, 400);
      const { error } = await admin.auth.admin.updateUserById(String(body.user_id), { password });
      if (error) return json({ error: error.message }, 400);
      return json({ ok: true });
    }

    return json({ error: 'Unknown action' }, 400);
  } catch (e) {
    return json({ error: (e as Error).message }, 500);
  }
});
