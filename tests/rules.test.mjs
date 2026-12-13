// Tests the Supabase schema (RLS + rule functions) as the `authenticated` role, the way the
// browser reaches it through PostgREST. Needs TEST_DATABASE_URL pointing at a throw-away
// database with the migration applied and a minimal auth schema (see tests/README).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';

pg.types.setTypeParser(20, Number);
const pool = new pg.Pool({ connectionString: process.env.TEST_DATABASE_URL, max: 12 });
const q = async (sql, p = []) => (await pool.query(sql, p)).rows;

/** run sql as a signed-in user (role authenticated + JWT subject), in its own transaction */
async function as(uid, sql, params = []) {
  const c = await pool.connect();
  try {
    await c.query('begin');
    await c.query('set local role authenticated');
    await c.query("select set_config('request.jwt.claim.sub', $1, true)", [uid]);
    const r = await c.query(sql, params);
    await c.query('commit');
    return r.rows;
  } catch (e) {
    await c.query('rollback');
    throw e;
  } finally {
    c.release();
  }
}
const rejects = (p, re) => assert.rejects(p, (e) => re.test(e.message));

let admin, w21, w22, stranger, d21, d22, B1, B2, rec;
const tomorrow = () => { const d = new Date(Date.now() + 7 * 3600e3 + 86400e3); return d.toISOString().slice(0, 10); };
const today = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
const lines = (...l) => JSON.stringify(l.map(([basket_id, qty]) => ({ basket_id, qty })));
const bal = async (uid, id) => (await as(uid, 'select * from public.basket_balances() where basket_id = $1', [id]))[0];

before(async () => {
  await q(`alter table public.movements disable trigger movements_no_change;
    truncate public.movements, public.booking_lines, public.bookings, private.booking_counters, public.app_users,
             public.recipients, public.baskets, public.departments, auth.users restart identity cascade;
    alter table public.movements enable trigger movements_no_change;`);
  [admin, w21, w22, stranger] = (await q(`insert into auth.users (email) values ('a@x'),('w21@x'),('w22@x'),('s@x') returning id`)).map((r) => r.id);
  [d21, d22] = (await q(`insert into public.departments (name) values ('เชื่อม 2/1'),('เชื่อม 2/2') returning id`)).map((r) => r.id);
  await q(`insert into public.app_users (id, full_name, email, role, department_id) values
    ($1,'Admin','a@x','admin',null), ($2,'W21','w21@x','dept',$4), ($3,'W22','w22@x','dept',$5)`, [admin, w21, w22, d21, d22]);
  [B1, B2] = (await q(`insert into public.baskets (code,name) values ('B-01','ใหญ่'),('B-02','กลาง') returning id`)).map((r) => r.id);
  rec = (await q(`insert into public.recipients (name) values ('พ่นสี 1') returning id`))[0].id;
  await as(admin, 'select public.receive_baskets($1,null,$2,$3)', ['other', today(), lines([B1, 100])]);
});
after(() => pool.end());

test('nobody can write tables directly or call rules without signing in', async () => {
  await rejects(as(w21, `insert into public.movements (type,basket_id,qty,source,movement_date,created_by) values ('receive',$1,999,'other',current_date,$2)`, [B1, w21]), /permission denied/);
  await rejects(as(admin, `update public.bookings set status = 'approved'`), /permission denied/);
  await rejects(q(`set role anon; select public.basket_balances()`), /permission denied/);
  await q('reset role');
});

test('a signed-up stranger without an app_users row sees nothing and can do nothing', async () => {
  assert.equal((await as(stranger, 'select * from public.baskets')).length, 0);
  await rejects(as(stranger, 'select public.create_booking($1,$2)', [tomorrow(), lines([B1, 1])]), /เข้าสู่ระบบ/);
});

test('booking reserves at once, refuses above available, and departments only see their own', async () => {
  await rejects(as(w21, 'select public.create_booking($1,$2)', [tomorrow(), lines([B1, 101])]), /จองได้สูงสุด 100 ใบ/);
  const [{ create_booking: k }] = await as(w21, 'select public.create_booking($1,$2,$3)', [tomorrow(), lines([B1, 30]), 'เช้า']);
  assert.match(k.booking_no, /^BK-\d{8}-\d{3}$/);
  assert.equal((await bal(w22, B1)).available, 70);
  assert.equal((await as(w22, 'select * from public.bookings')).length, 0, 'other department cannot read it');
  assert.equal((await as(w21, 'select * from public.bookings')).length, 1);
  await rejects(as(w22, 'select public.cancel_booking($1)', [k.id]), /แผนกตัวเอง/);
  await rejects(as(w21, 'select public.approve_booking($1)', [k.id]), /เฉพาะ Admin/);
  await rejects(as(admin, 'select public.reject_booking($1,$2)', [k.id, ' ']), /เหตุผล/);
  await as(admin, 'select public.approve_booking($1)', [k.id]);
  const b = await bal(admin, B1);
  assert.deepEqual([b.on_hand, b.reserved, b.available, b.at_departments], [70, 0, 70, 30]);
});

test('two departments booking the last baskets together: exactly one wins', async () => {
  const left = (await bal(admin, B1)).available;
  const r = await Promise.allSettled([
    as(w21, 'select public.create_booking($1,$2)', [tomorrow(), lines([B1, left])]),
    as(w22, 'select public.create_booking($1,$2)', [tomorrow(), lines([B1, left])]),
  ]);
  assert.equal(r.filter((x) => x.status === 'fulfilled').length, 1);
  assert.equal((await bal(admin, B1)).available, 0);
  // free it again for later tests
  const [p] = await as(admin, `select id from public.bookings where status = 'pending'`);
  await as(admin, 'select public.reject_booking($1,$2)', [p.id, 'ทดสอบ']);
});

test('department issue cannot exceed its stock; return to central leaves dept stock alone', async () => {
  await rejects(as(w21, 'select public.dept_issue($1,$2,$3)', [rec, today(), lines([B1, 31])]), /จ่ายได้สูงสุด 30 ใบ/);
  await as(w21, 'select public.dept_issue($1,$2,$3)', [rec, today(), lines([B1, 10])]);
  const mine = await as(w21, 'select * from public.dept_stock()');
  assert.equal(mine.length, 1);
  assert.equal(mine[0].on_hand, 20);
  assert.equal((await as(w22, 'select * from public.dept_stock()')).length, 0);
  await as(admin, 'select public.receive_baskets($1,$2,$3,$4)', ['dept_return', d21, today(), lines([B1, 10])]);
  assert.equal((await as(w21, 'select * from public.dept_stock()'))[0].on_hand, 20);
  assert.equal((await bal(admin, B1)).on_hand, 80);
});

test('write-off respects reservations; ledger is append-only; codes unique', async () => {
  await as(w22, 'select public.create_booking($1,$2)', [tomorrow(), lines([B1, 75])]);
  await rejects(as(admin, 'select public.adjust_out($1,$2,$3)', [B1, 6, 'หาย']), /สูงสุด 5 ใบ/);
  await as(admin, 'select public.adjust_out($1,$2,$3)', [B1, 5, 'หาย']);
  await rejects(q('delete from public.movements'), /append-only/);
  await rejects(as(admin, 'select public.save_basket(null,$1,$2)', ['b-01', 'ซ้ำ']), /มีอยู่แล้ว/);
});

test('deactivated user loses access immediately; admin cannot deactivate self', async () => {
  await rejects(as(admin, 'select public.set_user_active($1,false)', [admin]), /ตัวเอง/);
  await as(admin, 'select public.set_user_active($1,false)', [w21]);
  assert.equal((await as(w21, 'select * from public.bookings')).length, 0);
  await rejects(as(w21, 'select public.basket_balances()'), /เข้าสู่ระบบ/);
  await as(admin, 'select public.set_user_active($1,true)', [w21]);
});
