// admin-users — create accounts and reset passwords. Only an active Admin may call it.
// The service role key stays on the server; the browser sends only the signed-in user's JWT.
import { createClient } from 'npm:@supabase/supabase-js@2.120.0';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return reply(405, { error: 'method not allowed' });

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // who is calling?
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  const { data: who, error: whoErr } = await admin.auth.getUser(token);
  if (whoErr || !who?.user) return reply(401, { error: 'กรุณาเข้าสู่ระบบใหม่' });
  const { data: me } = await admin.from('app_users').select('id, role, active').eq('id', who.user.id).maybeSingle();
  if (!me || !me.active || me.role !== 'admin') return reply(403, { error: 'เฉพาะ Admin เท่านั้น' });

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return reply(400, { error: 'ข้อมูลไม่ถูกต้อง' }); }
  const password = String(body.password ?? '');
  if (password.length < 8) return reply(400, { error: 'รหัสผ่านอย่างน้อย 8 ตัวอักษร' });

  if (body.action === 'create') {
    const email = String(body.email ?? '').trim().toLowerCase();
    const fullName = String(body.full_name ?? '').trim();
    const empCode = String(body.emp_code ?? '').trim() || null;
    const role = body.role === 'admin' ? 'admin' : 'dept';
    const departmentId = role === 'dept' ? Number(body.department_id) || null : null;
    if (!fullName) return reply(400, { error: 'กรุณาระบุชื่อ–นามสกุล' });
    if (!/^[^\s@]+@[^\s@]+$/.test(email)) return reply(400, { error: 'อีเมลไม่ถูกต้อง' });
    if (role === 'dept' && !departmentId) return reply(400, { error: 'กรุณาเลือกแผนกที่สังกัด' });
    const { data: dupEmail } = await admin.from('app_users').select('id').eq('email', email).limit(1);
    const { data: dupCode } = empCode ? await admin.from('app_users').select('id').eq('emp_code', empCode).limit(1) : { data: [] };
    if (dupEmail?.length || dupCode?.length) return reply(409, { error: 'อีเมลหรือรหัสพนักงานนี้มีอยู่แล้ว' });

    const { data: created, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
    if (error || !created.user) return reply(400, { error: error?.message ?? 'สร้างบัญชีไม่สำเร็จ' });
    const { error: insErr } = await admin.from('app_users').insert({
      id: created.user.id, full_name: fullName, email, emp_code: empCode, role, department_id: departmentId,
    });
    if (insErr) {
      await admin.auth.admin.deleteUser(created.user.id);
      return reply(400, { error: insErr.message });
    }
    return reply(200, { ok: true });
  }

  if (body.action === 'set_password') {
    const userId = String(body.user_id ?? '');
    const { data: target } = await admin.from('app_users').select('id').eq('id', userId).maybeSingle();
    if (!target) return reply(404, { error: 'ไม่พบบัญชี' });
    const { error } = await admin.auth.admin.updateUserById(userId, { password });
    if (error) return reply(400, { error: error.message });
    return reply(200, { ok: true });
  }

  return reply(400, { error: 'ไม่รู้จักคำสั่ง' });
});
