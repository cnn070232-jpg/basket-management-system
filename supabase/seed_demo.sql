-- Demo data matching the prototype. Run once in the Supabase SQL editor (or via MCP).
-- All demo accounts use password basket1234 — change them before real use.
do $$
declare
  pw text := 'basket1234';
  d21 bigint; d22 bigint; d31 bigint;
  admin uuid; w21 uuid; w21b uuid; w22 uuid; w31 uuid;
  b1 bigint; b2 bigint; b3 bigint; b4 bigint;
  r1 bigint; k bigint; t date := (now() at time zone 'Asia/Bangkok')::date;
begin
  if exists (select 1 from public.app_users) then raise notice 'already seeded'; return; end if;

  insert into public.departments (name) values ('เชื่อม 2/1') returning id into d21;
  insert into public.departments (name) values ('เชื่อม 2/2') returning id into d22;
  insert into public.departments (name) values ('เชื่อม 3/1 บน') returning id into d31;

  -- auth users (email + password, already confirmed) and their app profile
  create temp table _u (email text, full_name text, emp_code text, role text, dept bigint, id uuid default gen_random_uuid()) on commit drop;
  insert into _u (email, full_name, emp_code, role, dept) values
    ('somchai.admin@factory.co.th', 'สมชาย (Admin)', 'EMP-0012', 'admin', null),
    ('weld21@factory.co.th', 'วิชัย ใจดี', 'EMP-1042', 'dept', d21),
    ('napa.w21@factory.co.th', 'นภา สุขสม', 'EMP-1088', 'dept', d21),
    ('weld22@factory.co.th', 'ธนา ช่างเชื่อม', 'EMP-1105', 'dept', d22),
    ('weld31@factory.co.th', 'สุดา คุมไลน์', 'EMP-1120', 'dept', d31);
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                          raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                          confirmation_token, email_change, email_change_token_new, recovery_token)
    select '00000000-0000-0000-0000-000000000000', id, 'authenticated', 'authenticated', email,
           extensions.crypt(pw, extensions.gen_salt('bf')), now(),
           '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', ''
    from _u;
  insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    select gen_random_uuid(), id, id::text, jsonb_build_object('sub', id::text, 'email', email, 'email_verified', true),
           'email', now(), now(), now() from _u;
  insert into public.app_users (id, full_name, email, emp_code, role, department_id)
    select id, full_name, email, emp_code, role, dept from _u;
  select id into admin from _u where email = 'somchai.admin@factory.co.th';
  select id into w21 from _u where email = 'weld21@factory.co.th';
  select id into w22 from _u where email = 'weld22@factory.co.th';
  select id into w31 from _u where email = 'weld31@factory.co.th';

  insert into public.baskets (code, name) values ('B-01', 'ตะกร้าเหล็กมาตรฐาน (ใหญ่)') returning id into b1;
  insert into public.baskets (code, name) values ('B-02', 'ตะกร้าลวดเชื่อม (กลาง)') returning id into b2;
  insert into public.baskets (code, name) values ('B-03', 'ตะกร้าอะไหล่มีฝาปิด (เล็ก)') returning id into b3;
  insert into public.baskets (code, name) values ('B-04', 'ตะกร้าพลาสติกใส่อุปกรณ์') returning id into b4;
  insert into public.recipients (name) values ('สายงานพ่นสี 1') returning id into r1;
  insert into public.recipients (name) values ('สายงานพ่นสี 2'), ('แผนกประกอบ'), ('คลังสินค้าสำเร็จรูป');

  -- opening stock at central
  insert into public.movements (type, basket_id, qty, source, movement_date, note, created_by, created_at)
  values ('receive', b1, 165, 'other', t - 5, 'ยอดตั้งต้น (ตรวจนับ)', admin, now() - interval '120 hours'),
         ('receive', b2, 70, 'other', t - 5, 'ยอดตั้งต้น (ตรวจนับ)', admin, now() - interval '120 hours'),
         ('receive', b3, 75, 'other', t - 5, 'ยอดตั้งต้น (ตรวจนับ)', admin, now() - interval '120 hours'),
         ('receive', b4, 33, 'other', t - 5, 'ยอดตั้งต้น (ตรวจนับ)', admin, now() - interval '120 hours');

  -- approved bookings (with their issue movements), one rejected, three pending
  insert into public.bookings (booking_no, department_id, need_date, status, created_by, created_at, decided_by, decided_at)
    values ('BK-DEMO-901', d21, t - 2, 'approved', w21, now() - interval '72 hours', admin, now() - interval '71 hours') returning id into k;
  insert into public.booking_lines (booking_id, basket_id, qty) values (k, b1, 50), (k, b3, 15), (k, b4, 12);
  insert into public.movements (type, basket_id, qty, department_id, booking_id, movement_date, created_by, created_at)
    select 'approve_issue', basket_id, qty, d21, k, t - 3, admin, now() - interval '71 hours' from public.booking_lines where booking_id = k;

  insert into public.bookings (booking_no, department_id, need_date, status, created_by, created_at, decided_by, decided_at)
    values ('BK-DEMO-902', d22, t - 2, 'approved', w22, now() - interval '70 hours', admin, now() - interval '69 hours') returning id into k;
  insert into public.booking_lines (booking_id, basket_id, qty) values (k, b1, 20), (k, b2, 15), (k, b3, 10);
  insert into public.movements (type, basket_id, qty, department_id, booking_id, movement_date, created_by, created_at)
    select 'approve_issue', basket_id, qty, d22, k, t - 3, admin, now() - interval '69 hours' from public.booking_lines where booking_id = k;

  insert into public.bookings (booking_no, department_id, need_date, status, created_by, created_at, decided_by, decided_at)
    values ('BK-DEMO-903', d31, t - 2, 'approved', w31, now() - interval '68 hours', admin, now() - interval '67 hours') returning id into k;
  insert into public.booking_lines (booking_id, basket_id, qty) values (k, b1, 15), (k, b2, 10), (k, b4, 5);
  insert into public.movements (type, basket_id, qty, department_id, booking_id, movement_date, created_by, created_at)
    select 'approve_issue', basket_id, qty, d31, k, t - 3, admin, now() - interval '67 hours' from public.booking_lines where booking_id = k;

  insert into public.bookings (booking_no, department_id, need_date, status, created_by, created_at, decided_by, decided_at, reject_reason)
    values ('BK-DEMO-904', d21, t - 1, 'rejected', w21, now() - interval '48 hours', admin, now() - interval '47 hours', 'ตะกร้าอยู่ระหว่างซ่อมบำรุง') returning id into k;
  insert into public.booking_lines (booking_id, basket_id, qty) values (k, b2, 25);

  insert into public.bookings (booking_no, department_id, need_date, created_by, created_at)
    values ('BK-DEMO-905', d22, t + 2, w22, now() - interval '3 hours') returning id into k;
  insert into public.booking_lines (booking_id, basket_id, qty) values (k, b1, 20);
  insert into public.bookings (booking_no, department_id, need_date, created_by, created_at)
    values ('BK-DEMO-906', d21, t + 2, w21, now() - interval '2 hours') returning id into k;
  insert into public.booking_lines (booking_id, basket_id, qty) values (k, b1, 10);
  insert into public.bookings (booking_no, department_id, need_date, created_by, created_at)
    values ('BK-DEMO-907', d31, t + 3, w31, now() - interval '1 hours') returning id into k;
  insert into public.booking_lines (booking_id, basket_id, qty) values (k, b2, 45), (k, b3, 15), (k, b4, 2);

  -- department issues to a recipient
  insert into public.movements (type, basket_id, qty, department_id, recipient_id, movement_date, created_by, created_at)
  values ('dept_issue', b1, 20, d21, r1, t, w21, now() - interval '30 minutes'),
         ('dept_issue', b4, 4, d21, r1, t, w21, now() - interval '29 minutes');
end $$;
