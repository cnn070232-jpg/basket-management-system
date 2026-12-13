// ---------------------------------------------------------------- state & routing
const ui = { flash: null, modal: null, book: { step: 'select', needDate: '', qty: {}, note: '', dateErr: false }, issue: null, receive: null, bookingsFilter: 'all', approvalsDate: '', bkSearch: '', bkStatus: 'all', userFilter: '', usersTab: 'users', confirm: null, loading: true };
const me = () => db?.me ?? null;
const route = () => location.hash.slice(1) || '/login';
function go(path) { ui.flash = null; ui.modal = null; ui.confirm = null; if (location.hash.slice(1) === path) render(); else location.hash = path; }
window.addEventListener('hashchange', () => { ui.flash = null; ui.modal = null; ui.confirm = null; render(); window.scrollTo(0, 0); });

function render() {
  const app = document.getElementById('app');
  if (ui.loading) { app.innerHTML = `<div class="min-h-screen flex items-center justify-center text-light-on-surface-variant font-body text-body-md">กำลังโหลดข้อมูล…</div>`; return; }
  const u = me(); const r = route();
  if (!u && r !== '/login') return go('/login');
  if (u && (r === '/login' || r === '/')) return go(u.role === 'admin' ? '/admin/approvals' : '/dept/book');
  if (u && u.role === 'dept' && r.startsWith('/admin')) return go('/dept/book');
  if (u && u.role === 'admin' && r.startsWith('/dept')) return go('/admin/approvals');
  const pages = { '/login': pLogin, '/dept/book': pBook, '/dept/bookings': pBookings, '/dept/stock': pDeptStock, '/dept/issue': pIssue,
    '/admin/approvals': pApprovals, '/admin/stock': pAdminStock, '/admin/receive': pReceive, '/admin/baskets': pBaskets, '/admin/users': pUsers };
  const page = pages[r] || pages['/login'];
  app.innerHTML = r === '/login' ? page() : r.startsWith('/dept') ? deptShell(u, page(u)) : adminShell(u, page(u));
  document.title = (document.querySelector('h1')?.textContent || 'ระบบบริหารตะกร้า') + ' — ระบบบริหารตะกร้า';
}
