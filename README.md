# ระบบบริหารตะกร้า (Basket Management System)

ระบบจองและบริหารสต็อคตะกร้าระหว่างแผนกผู้ใช้ตะกร้า (เช่น เชื่อม 2/1, 2/2, 3/1 บน) กับแผนกบริหารตะกร้า (Admin)
ตาม PRD v0.1 (13 ธ.ค. 2026)

**เว็บใช้งาน:** https://basket-management-system.vercel.app

- **หน้าเว็บ:** เว็บ static บน Vercel (build อัตโนมัติทุกครั้งที่ push ขึ้น `main`) ใช้ได้ทั้งมือถือและคอม
- **ข้อมูลและกติกา:** Supabase (PostgreSQL + Auth) โปรเจกต์ `basket-management-system` region สิงคโปร์

## สถาปัตยกรรม

```
เบราว์เซอร์ (Vercel)
  │  เข้าสู่ระบบด้วยอีเมล/รหัสผ่าน (Supabase Auth)
  │  อ่านข้อมูล → ตาราง (RLS กรองให้เห็นเฉพาะที่มีสิทธิ์)
  │  บันทึกข้อมูล → เรียกฟังก์ชันกติกา (rpc) เท่านั้น
  ▼
Supabase
  public.*   ตาราง + ฟังก์ชันที่เบราว์เซอร์เรียกได้
  private.*  ฟังก์ชันกติกาจริง (security definer) ตรวจสิทธิ์ผู้เรียกทุกครั้ง
  edge function admin-users  สร้างบัญชี / ตั้งรหัสผ่านใหม่ (ใช้ service key ฝั่ง server)
```

กติกาทั้งหมดบังคับใช้ในฐานข้อมูล ไม่ได้อยู่ในหน้าเว็บ ต่อให้มีคนแก้โค้ดในเบราว์เซอร์ก็ข้ามกติกาไม่ได้

- จองแล้วกันยอดทันที (ยอดว่างให้จอง = คงเหลือจริง − รออนุมัติ) ระบบล็อกแถวตะกร้าระหว่างบันทึก ถ้าสองแผนกจองใบสุดท้ายพร้อมกัน จะสำเร็จเพียงใบเดียว
- อนุมัติ = จ่ายออกทันที ปฏิเสธต้องใส่เหตุผล ปฏิเสธหรือยกเลิกแล้วคืนยอด
- แผนกจ่ายตะกร้าได้ไม่เกินสต็อคของแผนก ตะกร้ากลับเข้าคลังกลางผ่านการรับเข้าของ Admin เท่านั้น
- ตาราง `movements` (ประวัติรับ–จ่าย) แก้ไขหรือลบไม่ได้ ยอดทุกตัวคำนวณจากตารางนี้
- แผนกเห็นเฉพาะข้อมูลแผนกตัวเอง ไม่มีใครเขียนตารางตรงๆ ผ่าน API ได้ บัญชีหรือแผนกที่ถูกปิดใช้งานจะเสียสิทธิ์ทันที

## บัญชีตัวอย่าง

รหัสผ่านทุกบัญชีคือ `basket1234` **ให้ Admin เปลี่ยนรหัสผ่านทุกบัญชีที่หน้า "จัดการแผนกและผู้ใช้" ก่อนใช้งานจริง**

| อีเมล | สิทธิ์ |
| --- | --- |
| somchai.admin@factory.co.th | Admin คลังกลาง |
| weld21@factory.co.th | เชื่อม 2/1 |
| weld22@factory.co.th | เชื่อม 2/2 |
| weld31@factory.co.th | เชื่อม 3/1 บน |

## เริ่มใช้งานจริง

1. Admin ตั้งรหัสผ่านใหม่ให้ทุกบัญชี แล้วเพิ่มบัญชีจริงของแต่ละแผนก
2. ล้างข้อมูลตัวอย่างโดยรัน SQL ด้านล่างใน Supabase → SQL Editor (ข้อมูลหลักคือแผนก ตะกร้า ผู้รับ และบัญชีผู้ใช้ ยังอยู่ครบ):
   ```sql
   alter table public.movements disable trigger movements_no_change;
   truncate public.movements, public.booking_lines, public.bookings, private.booking_counters;
   alter table public.movements enable trigger movements_no_change;
   ```
3. ตรวจนับตะกร้าจริง แล้วบันทึกยอดตั้งต้นที่หน้า "รับเข้าตะกร้า" (แหล่งที่มา "อื่นๆ" หมายเหตุ "ยอดตั้งต้น")
4. ใน Supabase → Authentication → Sign In / Providers ให้ปิด "Allow new users to sign up" เพราะบัญชีทุกบัญชีสร้างโดย Admin (ถึงไม่ปิด คนที่สมัครเองก็ไม่เห็นข้อมูลใดๆ เพราะไม่มีสิทธิ์ใน `app_users` แต่ปิดไว้จะสะอาดกว่า)

## แก้ไขหน้าเว็บ

แก้ไฟล์ใน `src/` แล้ว push ขึ้น `main` Vercel จะ build และอัปเดตเว็บให้อัตโนมัติ ถ้าจะลองบนเครื่องก่อน:

```bash
npm install
npm run build        # สร้าง dist/ (index.html + config.js + supabase-js) แล้วเปิด dist/index.html
```

| ไฟล์ | หน้าที่ |
| --- | --- |
| `src/app.html` | หน้าจอทั้งหมดและการเรียก Supabase |
| `vercel.json`, `build.mjs` | ตั้งค่า build บน Vercel (ส่งออกเฉพาะ `dist/`) |
| `config.js` | URL และ publishable key ของโปรเจกต์ Supabase (เปิดเผยได้) |
| `supabase/migrations/` | ตาราง, RLS, ฟังก์ชันกติกา |
| `supabase/functions/admin-users/` | edge function สร้างบัญชี / ตั้งรหัสผ่าน |
| `supabase/seed_demo.sql` | ข้อมูลตัวอย่าง |
| `tests/rules.test.mjs` | ทดสอบ RLS และกติกา (ดู `tests/README.md`) |
| `vendor/` | supabase-js 2.120.0 (ล็อกเวอร์ชัน ไม่โหลดจาก CDN) |
