// ---------------------------------------------------------------- Supabase data layer
// Business rules run inside the database (see supabase/migrations). The page only reads what
// row-level security lets the signed-in user see and calls the rule functions.
const sb = window.supabase.createClient(window.BMS_CONFIG.supabaseUrl, window.BMS_CONFIG.supabaseKey, {
  auth: { persistSession: true, autoRefreshToken: true },
});
let db = null;          // cache of what this user may see; null until signed in and loaded
let session = null;

const byId = (arr, id) => (arr || []).find((x) => String(x.id) === String(id));
const must = ({ data, error }) => { if (error) throw error; return data; };

async function refresh() {
  const { data: s } = await sb.auth.getSession();
  session = s.session;
  if (!session) { db = null; return; }
  const meRow = must(await sb.from('app_users').select('*').eq('id', session.user.id).maybeSingle());
  if (!meRow || !meRow.active) { db = { me: null }; return; }
  const isAdmin = meRow.role === 'admin';
  const [departments, baskets, recipients, bookings, movements, names, balances, deptStock, users] = await Promise.all([
    sb.from('departments').select('*').order('name'),
    sb.from('baskets').select('*').order('code'),
    sb.from('recipients').select('*').order('name'),
    sb.from('bookings').select('*, booking_lines(basket_id, qty)').order('created_at', { ascending: false }).limit(1000),
    sb.from('movements').select('*').order('created_at', { ascending: false }).limit(1000),
    sb.rpc('user_names'),
    sb.rpc('basket_balances'),
    sb.rpc('dept_stock'),
    isAdmin ? sb.from('app_users').select('*').order('role', { ascending: false }).order('full_name') : Promise.resolve({ data: [] }),
  ]).then((rs) => rs.map(must));
  const userMap = (u) => ({ id: u.id, fullName: u.full_name, email: u.email, empCode: u.emp_code, role: u.role, departmentId: u.department_id, active: u.active });
  db = {
    me: userMap(meRow),
    departments, baskets, recipients,
    bookings: bookings.map((b) => ({
      id: b.id, no: b.booking_no, departmentId: b.department_id, needDate: b.need_date, status: b.status, note: b.note || '',
      createdBy: b.created_by, createdAt: b.created_at, decidedBy: b.decided_by, decidedAt: b.decided_at, rejectReason: b.reject_reason,
      cancelledBy: b.cancelled_by, cancelledAt: b.cancelled_at,
      lines: b.booking_lines.map((l) => ({ basketId: l.basket_id, qty: l.qty })).sort((x, y) => x.basketId - y.basketId),
    })).map((b) => ({ ...b, createdAt: Date.parse(b.createdAt), decidedAt: b.decidedAt && Date.parse(b.decidedAt), cancelledAt: b.cancelledAt && Date.parse(b.cancelledAt) })),
    movements: movements.map((m) => ({
      id: m.id, type: m.type, basketId: m.basket_id, qty: m.qty, departmentId: m.department_id, recipientId: m.recipient_id,
      source: m.source, bookingId: m.booking_id, date: m.movement_date, note: m.note || '', by: m.created_by, createdAt: Date.parse(m.created_at),
    })),
    // admins get full accounts; everyone gets display names for "approved by …"
    users: isAdmin ? users.map(userMap) : names.map((n) => ({ id: n.id, fullName: n.full_name })),
    balances: balances.map((b) => ({ id: b.basket_id, code: b.code, name: b.name, active: b.active, onHand: b.on_hand, reserved: b.reserved, available: b.available, atDepts: b.at_departments })),
    deptStock,
  };
}

function balances() { return db.balances; }
function deptStock(deptId) {
  return db.deptStock.filter((r) => r.department_id === deptId)
    .map((r) => ({ ...byId(db.baskets, r.basket_id), onHand: r.on_hand, received: r.received, issued: r.issued }))
    .sort((a, b) => a.code.localeCompare(b.code));
}

const lines = (arr) => arr.map((l) => ({ basket_id: Number(l.basketId), qty: Number(l.qty) }));
const api = {
  createBooking: (o) => sb.rpc('create_booking', { p_need_date: o.needDate || null, p_lines: lines(o.lines), p_note: o.note || null }),
  cancelBooking: (id) => sb.rpc('cancel_booking', { p_booking: id }),
  approve: (id) => sb.rpc('approve_booking', { p_booking: id }),
  reject: (id, reason) => sb.rpc('reject_booking', { p_booking: id, p_reason: reason }),
  deptIssue: (o) => sb.rpc('dept_issue', { p_recipient: Number(o.recipientId) || null, p_date: o.date || null, p_lines: lines(o.lines), p_note: o.note || null }),
  receive: (o) => sb.rpc('receive_baskets', { p_source: o.source || null, p_department: Number(o.departmentId) || null, p_date: o.date || null, p_lines: lines(o.lines), p_note: o.note || null }),
  adjustOut: (o) => sb.rpc('adjust_out', { p_basket: o.basketId, p_qty: o.qty, p_note: o.note }),
  saveBasket: (id, code, name) => sb.rpc('save_basket', { p_id: id || null, p_code: code, p_name: name }),
  setActive: (table, id, v) => sb.rpc('set_active', { p_table: table, p_id: id, p_active: v }),
  setUserActive: (id, v) => sb.rpc('set_user_active', { p_user: id, p_active: v }),
  addNamed: (table, name) => sb.rpc('add_named', { p_table: table, p_name: name }),
  adminUsers: (body) => sb.functions.invoke('admin-users', { body }),
};

/** call the database, then reload what the user sees. Returns { ok, data } or { ok:false, error } in Thai. */
async function run(call) {
  setBusy(true);
  try {
    const { data, error } = await call();
    if (error) {
      let msg = error.message;
      if (error.context && typeof error.context.json === 'function') { try { msg = (await error.context.json()).error || msg; } catch {} }
      return { ok: false, error: /fetch|network/i.test(msg) ? 'เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ กรุณาลองใหม่' : msg };
    }
    await refresh();
    return { ok: true, data };
  } catch (e) {
    console.error(e);
    return { ok: false, error: 'เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ กรุณาลองใหม่' };
  } finally { setBusy(false); }
}
function setBusy(on) { document.body.style.cursor = on ? 'progress' : ''; document.getElementById('busy')?.classList.toggle('hidden', !on); }
