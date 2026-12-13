// ---------------------------------------------------------------- events
function setPath(path, v) { const k = path.split('.'); let o = ui; while (k.length > 1) o = o[k.shift()]; o[k[0]] = v; }
const flash = (ok, text, title) => { ui.flash = { ok, text, title }; };
const linesFrom = (qty) => Object.entries(qty).filter(([, q]) => q > 0).map(([k, q]) => ({ basketId: Number(k), qty: q }));
let busy = false;

document.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-act]'); if (!el) return;
  const act = el.dataset.act, rawId = el.dataset.id, id = Number(rawId);
  if (act === 'modal-backdrop' && e.target !== el) return;
  if (busy && !['flash-close', 'modal-close', 'modal-backdrop'].includes(act)) return;
  busy = true;
  try {
    switch (act) {
      case 'flash-close': ui.flash = null; return render();
      case 'modal-close': case 'modal-backdrop': ui.modal = null; return render();
      case 'logout': await sb.auth.signOut(); db = null; return go('/login');
      case 'refresh': await run(() => Promise.resolve({})); return render();
      case 'step': {
        const scope = el.dataset.scope, max = Number(el.dataset.max), bag = ui[scope].qty, cur = Math.min(bag[id] ?? 0, max);
        bag[id] = Math.max(0, Math.min(max, cur + Number(el.dataset.d))); return render();
      }
      case 'book-review':
        if (!ui.book.needDate) { ui.book.dateErr = true; render(); return window.scrollTo({ top: 0, behavior: 'smooth' }); }
        ui.flash = null; ui.book.step = 'confirm'; render(); return window.scrollTo(0, 0);
      case 'book-back': ui.book.step = 'select'; ui.flash = null; return render();
      case 'book-submit': {
        const s = ui.book;
        const r = await run(() => api.createBooking({ needDate: s.needDate, note: s.note, lines: linesFrom(s.qty) }));
        if (!r.ok) { await refresh(); flash(false, `${r.error} — ยอดว่างอัปเดตแล้ว กรุณาแก้ไขรายการ`, 'ส่งใบจองไม่สำเร็จ'); return render(); }
        flash(true, `เลขใบจอง ${r.data.booking_no} · สถานะ รออนุมัติ · ใช้ ${thDate(s.needDate)}`, 'ส่งใบจองสำเร็จ');
        ui.book = { step: 'select', needDate: '', qty: {}, note: '', dateErr: false }; render(); return window.scrollTo(0, 0);
      }
      case 'bk-filter': ui.bookingsFilter = el.dataset.v; return render();
      case 'confirm-ask': ui.confirm = id; return render();
      case 'confirm-no': ui.confirm = null; return render();
      case 'cancel-booking': {
        ui.confirm = null;
        const r = await run(() => api.cancelBooking(id));
        flash(r.ok, r.ok ? 'ยกเลิกใบจองแล้ว ยอดที่กันไว้คืนเป็นยอดว่างให้จอง' : r.error); return render();
      }
      case 'issue-submit': {
        const s = ui.issue; s.touched = true;
        if (!s.recipientId) { render(); return window.scrollTo({ top: 0, behavior: 'smooth' }); }
        const ls = linesFrom(s.qty), total = ls.reduce((a, l) => a + l.qty, 0), rn = byId(db.recipients, s.recipientId)?.name;
        const r = await run(() => api.deptIssue({ recipientId: s.recipientId, date: s.date, note: s.note, lines: ls }));
        if (r.ok) { flash(true, `จ่ายให้ ${rn} รวม ${total} ใบ (${ls.length} รายการ) สต็อคแผนกถูกตัดแล้ว`, 'บันทึกจ่ายสำเร็จ'); ui.issue = { ...s, qty: {}, note: '', touched: false }; }
        else flash(false, r.error);
        render(); return window.scrollTo(0, 0);
      }
      case 'approve': {
        const no = byId(db.bookings, id)?.no;
        const r = await run(() => api.approve(id));
        flash(r.ok, r.ok ? `อนุมัติ ${no} แล้ว ตะกร้าย้ายเข้าสต็อคแผนก` : r.error); return render();
      }
      case 'reject-open': return rejectModal(id);
      case 'reject-confirm': {
        const no = byId(db.bookings, id)?.no;
        return modalResult(await run(() => api.reject(id, val('m-reason'))), `ปฏิเสธ ${no} แล้ว ยอดคืนเป็นยอดว่างให้จอง`);
      }
      case 'writeoff-open': return writeOffModal();
      case 'writeoff-confirm': {
        const b = Number(val('m-basket')), q = Number(val('m-qty')), n = val('m-note');
        if (!b) return showModalError('กรุณาเลือกรหัสตะกร้า');
        if (!Number.isInteger(q) || q <= 0) return showModalError('จำนวนต้องเป็นจำนวนเต็มมากกว่า 0');
        return modalResult(await run(() => api.adjustOut({ basketId: b, qty: q, note: n })), `บันทึกจ่ายออก ${q} ใบ แล้ว`);
      }
      case 'rcv-add': ui.receive.rows.push({ basketId: '', qty: '' }); return render();
      case 'rcv-del': ui.receive.rows.splice(Number(el.dataset.i), 1); return render();
      case 'rcv-submit': {
        const s = ui.receive, ls = s.rows.filter((x) => x.basketId && Number(x.qty) > 0).map((x) => ({ basketId: Number(x.basketId), qty: Number(x.qty) }));
        const total = ls.reduce((a, l) => a + l.qty, 0);
        const r = await run(() => api.receive({ source: s.source, departmentId: s.deptId, date: s.date, note: s.note, lines: ls }));
        if (r.ok) { flash(true, `รับเข้า ${ls.length} รายการ รวม ${total} ใบ ยอดว่างให้จองเพิ่มแล้ว`); s.rows = [{ basketId: '', qty: '' }]; s.note = ''; }
        else flash(false, r.error);
        return render();
      }
      case 'basket-new': return basketModal(null);
      case 'basket-rename': return basketModal(id);
      case 'basket-save': {
        const bid = Number(el.dataset.id) || null, name = val('m-name'), code = val('m-code');
        return modalResult(await run(() => api.saveBasket(bid, code, name)), bid ? 'แก้ไขชื่อเรียบร้อย' : `เพิ่ม ${code.trim().toUpperCase()} เรียบร้อย`);
      }
      case 'basket-toggle': {
        const b = byId(db.baskets, id);
        const r = await run(() => api.setActive('baskets', id, !b.active));
        flash(r.ok, r.ok ? `${b.code} ${b.active ? 'ปิดใช้งานแล้ว (ซ่อนจากหน้าจองของแผนก)' : 'เปิดใช้งานแล้ว'}` : r.error); return render();
      }
      case 'users-tab': ui.usersTab = el.dataset.v; ui.flash = null; return render();
      case 'user-new': return userModal();
      case 'user-save': {
        const f = { action: 'create', full_name: val('m-fn'), email: val('m-em'), emp_code: val('m-ec'), role: val('m-role'), department_id: val('m-dept'), password: val('m-pw') };
        return modalResult(await run(() => api.adminUsers(f)), `เพิ่มบัญชี ${f.full_name} เรียบร้อย`);
      }
      case 'user-pw': return pwModal(rawId);
      case 'pw-save': {
        const name = byId(db.users, rawId)?.fullName;
        return modalResult(await run(() => api.adminUsers({ action: 'set_password', user_id: rawId, password: val('m-pw') })), `ตั้งรหัสผ่านใหม่ให้ ${name} แล้ว`);
      }
      case 'user-toggle': {
        const x = byId(db.users, rawId);
        const r = await run(() => api.setUserActive(rawId, !x.active));
        flash(r.ok, r.ok ? `${x.fullName} ${x.active ? 'ปิดใช้งานแล้ว' : 'เปิดใช้งานแล้ว'}` : r.error); return render();
      }
      case 'named-toggle': {
        const list = el.dataset.list, x = byId(db[list], id);
        const r = await run(() => api.setActive(list, id, !x.active));
        flash(r.ok, r.ok ? `${x.name} ${x.active ? 'ปิดใช้งานแล้ว' : 'เปิดใช้งานแล้ว'}` : r.error); return render();
      }
    }
  } finally { busy = false; }
});

document.addEventListener('submit', async (e) => {
  const f = e.target; e.preventDefault();
  if (busy) return;
  busy = true;
  try {
    if (f.dataset.form === 'login') {
      setBusy(true);
      const { error } = await sb.auth.signInWithPassword({ email: f.email.value.trim().toLowerCase(), password: f.password.value });
      if (error) { setBusy(false); flash(false, /invalid/i.test(error.message) ? 'อีเมลหรือรหัสผ่านไม่ถูกต้อง' : error.message); return render(); }
      await refresh(); setBusy(false);
      if (!me()) { await sb.auth.signOut(); db = null; flash(false, 'บัญชีนี้ยังไม่ได้รับสิทธิ์ใช้งาน หรือถูกปิดใช้งาน กรุณาติดต่อ Admin'); return render(); }
      ui.flash = null; return go(me().role === 'admin' ? '/admin/approvals' : '/dept/book');
    }
    if (f.dataset.form === 'named') {
      const name = f.name.value, list = f.dataset.list, word = f.dataset.word;
      const r = await run(() => api.addNamed(list, name));
      flash(r.ok, r.ok ? `เพิ่ม${word} ${name.trim()} เรียบร้อย` : r.error); render();
    }
  } finally { busy = false; }
});

// text inputs: keep typing smooth (no re-render) unless the field asks for one
document.addEventListener('input', (e) => {
  const t = e.target;
  if (t.dataset.bind) {
    setPath(t.dataset.bind, t.value);
    if (t.dataset.rerenderInput !== undefined) { const pos = t.selectionStart; render(); const n = document.querySelector(`[data-bind="${t.dataset.bind}"]`); n?.focus(); n?.setSelectionRange(pos, pos); }
  }
  if (t.dataset.row !== undefined) ui.receive.rows[Number(t.dataset.row)][t.dataset.field] = t.value;
});
document.addEventListener('change', (e) => {
  const t = e.target;
  if (t.dataset.qty) { const n = parseInt(t.value, 10); ui[t.dataset.qty].qty[t.dataset.id] = Number.isNaN(n) || n < 0 ? 0 : n; return render(); }
  if (t.dataset.bind) { setPath(t.dataset.bind, t.value); if (t.dataset.bind === 'book.needDate') ui.book.dateErr = false; if (t.dataset.rerender !== undefined) render(); }
  if (t.dataset.row !== undefined) render();
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && ui.modal) { ui.modal = null; render(); } });

// coming back to the tab pulls the latest figures (another department may have booked meanwhile)
document.addEventListener('visibilitychange', async () => {
  if (document.visibilityState === 'visible' && db?.me && !ui.modal && !busy) { await refresh(); render(); }
});
sb.auth.onAuthStateChange((event) => { if (event === 'SIGNED_OUT') { db = null; render(); } });

(async () => {
  try { await refresh(); } catch (e) { console.error(e); flash(false, 'เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ กรุณาลองใหม่'); }
  ui.loading = false;
  render();
})();
