# ทดสอบกติกาในฐานข้อมูล

`rules.test.mjs` ทดสอบ RLS และฟังก์ชันกติกาในฐานะ role `authenticated` แบบเดียวกับที่หน้าเว็บเรียกผ่าน Supabase
ใช้กับ PostgreSQL ที่ทิ้งได้ (ห้ามใช้กับโปรเจกต์จริง)

```bash
createdb bms_test
psql bms_test <<'SQL'
create role anon nologin; create role authenticated nologin;
create schema auth; create schema extensions;
create table auth.users (id uuid primary key default gen_random_uuid(), email text);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth to anon, authenticated; grant execute on function auth.uid() to anon, authenticated;
grant usage on schema public to anon, authenticated;
SQL
psql bms_test -f supabase/migrations/20261213090000_basket_system.sql
TEST_DATABASE_URL=postgres://localhost/bms_test npm test
```
