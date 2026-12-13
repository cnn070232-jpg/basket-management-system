// ---------------------------------------------------------------- login
function pLogin() {
  return `<main class="min-h-screen flex flex-col items-center justify-center px-page-margin py-section">
    <div class="w-full max-w-sm flex flex-col gap-gutter-xl">
      <div class="flex flex-col items-center text-center gap-gutter-md">
        <div class="w-12 h-12 rounded-md bg-light-primary text-light-on-primary flex items-center justify-center">${icon('inventory_2', 'text-[26px]')}</div>
        <h1 class="font-headline text-headline-lg-mobile">ระบบบริหารตะกร้า</h1>
        <p class="font-body text-body-md text-light-on-surface-variant">เข้าสู่ระบบด้วยอีเมลบริษัท ระบบจะพาไปยังหน้าของแผนกหรือ Admin อัตโนมัติ</p></div>
      <form data-form="login" class="${card} p-gutter-xl flex flex-col gap-gutter-lg">
        ${ui.flash && !ui.flash.ok ? banner('error', '', ui.flash.text, false) : ''}
        ${field('อีเมลบริษัท', true, `<input name="email" type="email" required autocomplete="username" autocapitalize="none" placeholder="เช่น weld21@factory.co.th" class="${input}">`)}
        ${field('รหัสผ่าน', true, `<input name="password" type="password" required autocomplete="current-password" class="${input}">`)}
        <button class="${btn.primary} w-full">${icon('login')}เข้าสู่ระบบ</button>
      </form>
      <p class="font-body text-body-sm text-light-on-surface-variant text-center">บัญชีฝั่งแผนกจะเห็นเฉพาะข้อมูลแผนกตนเอง · บัญชี Admin เห็นข้อมูลทุกแผนก · ลืมรหัสผ่านให้ติดต่อ Admin</p>
    </div></main>`;
}
