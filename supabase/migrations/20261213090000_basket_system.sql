-- ระบบบริหารตะกร้า (Basket Management System) — Supabase schema
--
-- Security model
--   * Tables live in `public` with RLS on. Signed-in users can only SELECT rows they are
--     allowed to see; nobody can INSERT / UPDATE / DELETE tables through the Data API.
--   * Every write goes through a function in `public` (SECURITY INVOKER wrapper) that calls a
--     SECURITY DEFINER function in the unexposed `private` schema. Each private function
--     checks who the caller is (auth.uid() → app_users) before doing anything.
--   * Stock is never stored: it is derived from the append-only `movements` ledger.

create extension if not exists pgcrypto with schema extensions;
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

-- ---------------------------------------------------------------- tables

create table public.departments (
  id          bigint generated always as identity primary key,
  name        text not null unique,
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);

-- one row per person allowed to use the app; role lives here, never in user_metadata
create table public.app_users (
  id             uuid primary key references auth.users(id) on delete cascade,
  full_name      text not null,
  email          text not null unique,
  emp_code       text unique,
  role           text not null check (role in ('dept', 'admin')),
  department_id  bigint references public.departments(id),
  active         boolean not null default true,
  created_at     timestamptz not null default now(),
  constraint app_users_dept_role check ((role = 'dept') = (department_id is not null))
);
create index app_users_department_id_idx on public.app_users (department_id);

create table public.baskets (
  id          bigint generated always as identity primary key,
  code        text not null unique,
  name        text not null,
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);

create table public.recipients (
  id          bigint generated always as identity primary key,
  name        text not null unique,
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);

create table public.bookings (
  id              bigint generated always as identity primary key,
  booking_no      text not null unique,
  department_id   bigint not null references public.departments(id),
  need_date       date not null,
  status          text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'cancelled')),
  note            text,
  created_by      uuid not null references public.app_users(id),
  created_at      timestamptz not null default now(),
  decided_by      uuid references public.app_users(id),
  decided_at      timestamptz,
  reject_reason   text,
  cancelled_by    uuid references public.app_users(id),
  cancelled_at    timestamptz,
  constraint bookings_reject_reason check (status <> 'rejected' or coalesce(btrim(reject_reason), '') <> '')
);
create index bookings_department_idx on public.bookings (department_id, created_at desc);
create index bookings_pending_idx on public.bookings (created_at) where status = 'pending';
create index bookings_created_by_idx on public.bookings (created_by);
create index bookings_decided_by_idx on public.bookings (decided_by);
create index bookings_cancelled_by_idx on public.bookings (cancelled_by);

create table public.booking_lines (
  id          bigint generated always as identity primary key,
  booking_id  bigint not null references public.bookings(id) on delete cascade,
  basket_id   bigint not null references public.baskets(id),
  qty         integer not null check (qty > 0),
  unique (booking_id, basket_id)
);
create index booking_lines_basket_idx on public.booking_lines (basket_id);

-- receive (+central) · approve_issue (−central, +dept) · dept_issue (−dept) · adjust_out (−central)
create table public.movements (
  id             bigint generated always as identity primary key,
  type           text not null check (type in ('receive', 'approve_issue', 'dept_issue', 'adjust_out')),
  basket_id      bigint not null references public.baskets(id),
  qty            integer not null check (qty > 0),
  department_id  bigint references public.departments(id),
  recipient_id   bigint references public.recipients(id),
  source         text check (source in ('dept_return', 'new', 'repaired', 'other')),
  booking_id     bigint references public.bookings(id),
  movement_date  date not null,
  note           text,
  created_by     uuid not null references public.app_users(id),
  created_at     timestamptz not null default now(),
  constraint movements_shape check (
    (type = 'receive'       and source is not null and (source <> 'dept_return' or department_id is not null)) or
    (type = 'approve_issue' and department_id is not null and booking_id is not null) or
    (type = 'dept_issue'    and department_id is not null and recipient_id is not null) or
    (type = 'adjust_out'    and coalesce(btrim(note), '') <> ''))
);
create index movements_basket_idx on public.movements (basket_id);
create index movements_department_idx on public.movements (department_id, created_at desc);
create index movements_booking_idx on public.movements (booking_id);
create index movements_recipient_idx on public.movements (recipient_id);
create index movements_created_by_idx on public.movements (created_by);
create index movements_type_idx on public.movements (type, created_at desc);

create function private.movements_immutable() returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'movements are append-only; record an adjustment instead';
end $$;
create trigger movements_no_change before update or delete on public.movements
  for each row execute function private.movements_immutable();

create table private.booking_counters (day date primary key, last integer not null);

-- ---------------------------------------------------------------- who is calling

-- the signed-in, active app user (and active department), or null
create function private.actor() returns public.app_users
language sql stable security definer set search_path = '' as $$
  select u.* from public.app_users u
  left join public.departments d on d.id = u.department_id
  where u.id = (select auth.uid()) and u.active and (u.department_id is null or d.active)
$$;

create function private.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select role = 'admin' from private.actor()), false)
$$;

create function private.my_department() returns bigint
language sql stable security definer set search_path = '' as $$
  select department_id from private.actor()
$$;

create function private.is_active_user() returns boolean
language sql stable security definer set search_path = '' as $$
  select (select id from private.actor()) is not null
$$;

grant execute on function private.actor(), private.is_admin(), private.my_department(), private.is_active_user() to authenticated;

-- ---------------------------------------------------------------- read access (RLS)

alter table public.departments   enable row level security;
alter table public.app_users     enable row level security;
alter table public.baskets       enable row level security;
alter table public.recipients    enable row level security;
alter table public.bookings      enable row level security;
alter table public.booking_lines enable row level security;
alter table public.movements     enable row level security;

revoke all on public.departments, public.app_users, public.baskets, public.recipients,
              public.bookings, public.booking_lines, public.movements from anon, authenticated;
grant select on public.departments, public.app_users, public.baskets, public.recipients,
                public.bookings, public.booking_lines, public.movements to authenticated;

create policy "active users read departments" on public.departments for select to authenticated
  using ((select private.is_active_user()));
create policy "active users read baskets" on public.baskets for select to authenticated
  using ((select private.is_active_user()));
create policy "active users read recipients" on public.recipients for select to authenticated
  using ((select private.is_active_user()));

create policy "admin reads all users, others read themselves" on public.app_users for select to authenticated
  using ((select private.is_admin()) or (id = (select auth.uid()) and (select private.is_active_user())));

create policy "admin or own department reads bookings" on public.bookings for select to authenticated
  using ((select private.is_admin()) or department_id = (select private.my_department()));
create policy "admin or own department reads booking lines" on public.booking_lines for select to authenticated
  using ((select private.is_admin()) or exists (
    select 1 from public.bookings k where k.id = booking_id and k.department_id = (select private.my_department())));
create policy "admin or own department reads movements" on public.movements for select to authenticated
  using ((select private.is_admin()) or (department_id = (select private.my_department()) and type in ('approve_issue', 'dept_issue')));

-- ---------------------------------------------------------------- helpers for the rules

create function private.fail(msg text) returns void language plpgsql set search_path = '' as $$
begin raise exception using message = msg, errcode = 'P0001'; end $$;

create function private.bkk_today() returns date language sql stable set search_path = '' as $$
  select (now() at time zone 'Asia/Bangkok')::date
$$;

create function private.require_admin() returns public.app_users
language plpgsql stable security definer set search_path = '' as $$
declare a public.app_users;
begin
  a := private.actor();
  if a.id is null then perform private.fail('กรุณาเข้าสู่ระบบใหม่'); end if;
  if a.role <> 'admin' then perform private.fail('เฉพาะ Admin เท่านั้น'); end if;
  return a;
end $$;

create function private.require_dept() returns public.app_users
language plpgsql stable security definer set search_path = '' as $$
declare a public.app_users;
begin
  a := private.actor();
  if a.id is null then perform private.fail('กรุณาเข้าสู่ระบบใหม่'); end if;
  if a.role <> 'dept' then perform private.fail('เฉพาะบัญชีแผนกเท่านั้น'); end if;
  return a;
end $$;

-- [{"basket_id":1,"qty":5}, …] → merged, validated, sorted by basket id
create function private.norm_lines(p_lines jsonb) returns table (basket_id bigint, qty int)
language plpgsql set search_path = '' as $$
begin
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then
    perform private.fail('กรุณาเลือกอย่างน้อย 1 รายการ');
  end if;
  if exists (select 1 from jsonb_array_elements(p_lines) e
             where (e->>'qty') is null or (e->>'qty') !~ '^\d+$' or (e->>'qty')::int <= 0 or (e->>'basket_id') is null) then
    perform private.fail('จำนวนต้องเป็นจำนวนเต็มมากกว่า 0');
  end if;
  return query
    select (e->>'basket_id')::bigint, sum((e->>'qty')::int)::int
    from jsonb_array_elements(p_lines) e group by 1 order by 1;
end $$;

-- lock basket rows (id order → no deadlocks); every stock-changing function calls this first
create function private.lock_baskets(p_ids bigint[]) returns void
language plpgsql set search_path = '' as $$
declare n int;
begin
  select count(*) into n from (select id from public.baskets where id = any(p_ids) order by id for update) x;
  if n <> cardinality(array(select distinct unnest(p_ids))) then perform private.fail('ไม่พบรหัสตะกร้าที่เลือก'); end if;
end $$;

create function private.central_on_hand(p_basket bigint) returns int
language sql stable set search_path = '' as $$
  select coalesce(sum(case type when 'receive' then qty when 'approve_issue' then -qty when 'adjust_out' then -qty else 0 end), 0)::int
  from public.movements where basket_id = p_basket
$$;

create function private.reserved(p_basket bigint) returns int
language sql stable set search_path = '' as $$
  select coalesce(sum(l.qty), 0)::int from public.booking_lines l
  join public.bookings k on k.id = l.booking_id and k.status = 'pending' where l.basket_id = p_basket
$$;

create function private.dept_on_hand(p_dept bigint, p_basket bigint) returns int
language sql stable set search_path = '' as $$
  select coalesce(sum(case type when 'approve_issue' then qty when 'dept_issue' then -qty else 0 end), 0)::int
  from public.movements where department_id = p_dept and basket_id = p_basket and type in ('approve_issue', 'dept_issue')
$$;

-- ---------------------------------------------------------------- rules (private, security definer)

-- US-02: book; stock is reserved at once (Q2)
create function private.create_booking(p_need_date date, p_lines jsonb, p_note text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare a public.app_users; l record; b public.baskets; avail int; v_no text; v_id bigint; v_day date; v_n int;
begin
  a := private.require_dept();
  if p_need_date is null then perform private.fail('กรุณาระบุวันที่ต้องการใช้'); end if;
  if p_need_date < private.bkk_today() then perform private.fail('วันที่ต้องการใช้ต้องไม่ย้อนหลัง'); end if;
  create temp table if not exists _lines (basket_id bigint, qty int) on commit drop;
  truncate _lines;
  insert into _lines select * from private.norm_lines(p_lines);
  perform private.lock_baskets(array(select basket_id from _lines));
  for l in select * from _lines order by basket_id loop
    select * into b from public.baskets where id = l.basket_id;
    if not b.active then perform private.fail(b.code || ' ปิดการใช้งานแล้ว'); end if;
    avail := greatest(0, private.central_on_hand(l.basket_id) - private.reserved(l.basket_id));
    if l.qty > avail then
      perform private.fail(case when avail = 0 then b.code || ' ไม่มีของ (ยอดว่างให้จอง 0 ใบ)' else b.code || ' จองได้สูงสุด ' || avail || ' ใบ' end);
    end if;
  end loop;
  v_day := private.bkk_today();
  insert into private.booking_counters as c (day, last) values (v_day, 1)
    on conflict (day) do update set last = c.last + 1 returning last into v_n;
  v_no := 'BK-' || to_char(v_day, 'YYYYMMDD') || '-' || lpad(v_n::text, 3, '0');
  insert into public.bookings (booking_no, department_id, need_date, note, created_by)
    values (v_no, a.department_id, p_need_date, nullif(btrim(coalesce(p_note, '')), ''), a.id) returning id into v_id;
  insert into public.booking_lines (booking_id, basket_id, qty) select v_id, basket_id, qty from _lines;
  return jsonb_build_object('id', v_id, 'booking_no', v_no);
end $$;

-- US-03
create function private.cancel_booking(p_booking bigint) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare a public.app_users; k public.bookings;
begin
  a := private.require_dept();
  perform private.lock_baskets(array(select basket_id from public.booking_lines where booking_id = p_booking));
  select * into k from public.bookings where id = p_booking for update;
  if k.id is null then perform private.fail('ไม่พบใบจอง'); end if;
  if k.department_id <> a.department_id then perform private.fail('ยกเลิกได้เฉพาะใบจองของแผนกตัวเอง'); end if;
  if k.status <> 'pending' then perform private.fail('ยกเลิกได้เฉพาะใบจองที่รออนุมัติ'); end if;
  update public.bookings set status = 'cancelled', cancelled_by = a.id, cancelled_at = now() where id = p_booking;
end $$;

-- US-04: approve = issue (A3)
create function private.approve_booking(p_booking bigint) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare a public.app_users; k public.bookings; l record; oh int;
begin
  a := private.require_admin();
  perform private.lock_baskets(array(select basket_id from public.booking_lines where booking_id = p_booking));
  select * into k from public.bookings where id = p_booking for update;
  if k.id is null then perform private.fail('ไม่พบใบจอง'); end if;
  if k.status <> 'pending' then perform private.fail('ใบจองนี้ไม่ได้อยู่ในสถานะรออนุมัติแล้ว'); end if;
  for l in select basket_id, qty from public.booking_lines where booking_id = p_booking loop
    oh := private.central_on_hand(l.basket_id);
    if l.qty > oh then perform private.fail('คงเหลือจริงไม่พอจ่าย (มี ' || oh || ' ใบ ต้องจ่าย ' || l.qty || ' ใบ)'); end if;
  end loop;
  insert into public.movements (type, basket_id, qty, department_id, booking_id, movement_date, created_by)
    select 'approve_issue', basket_id, qty, k.department_id, k.id, private.bkk_today(), a.id
    from public.booking_lines where booking_id = p_booking;
  update public.bookings set status = 'approved', decided_by = a.id, decided_at = now() where id = p_booking;
end $$;

create function private.reject_booking(p_booking bigint, p_reason text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare a public.app_users; k public.bookings;
begin
  a := private.require_admin();
  if coalesce(btrim(p_reason), '') = '' then perform private.fail('กรุณาระบุเหตุผลก่อนปฏิเสธใบจอง'); end if;
  perform private.lock_baskets(array(select basket_id from public.booking_lines where booking_id = p_booking));
  select * into k from public.bookings where id = p_booking for update;
  if k.id is null then perform private.fail('ไม่พบใบจอง'); end if;
  if k.status <> 'pending' then perform private.fail('ใบจองนี้ไม่ได้อยู่ในสถานะรออนุมัติแล้ว'); end if;
  update public.bookings set status = 'rejected', decided_by = a.id, decided_at = now(), reject_reason = btrim(p_reason) where id = p_booking;
end $$;

-- US-06: department issues to a recipient (Q1)
create function private.dept_issue(p_recipient bigint, p_date date, p_lines jsonb, p_note text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare a public.app_users; l record; have int; v_code text;
begin
  a := private.require_dept();
  if p_recipient is null or not exists (select 1 from public.recipients where id = p_recipient and active) then
    perform private.fail('กรุณาเลือกผู้รับปลายทาง'); end if;
  if p_date is null then perform private.fail('กรุณาระบุวันที่จ่าย'); end if;
  create temp table if not exists _lines (basket_id bigint, qty int) on commit drop;
  truncate _lines;
  insert into _lines select * from private.norm_lines(p_lines);
  perform private.lock_baskets(array(select basket_id from _lines));
  for l in select * from _lines order by basket_id loop
    have := private.dept_on_hand(a.department_id, l.basket_id);
    if l.qty > have then
      select code into v_code from public.baskets where id = l.basket_id;
      perform private.fail(v_code || ' จ่ายได้สูงสุด ' || have || ' ใบ');
    end if;
  end loop;
  insert into public.movements (type, basket_id, qty, department_id, recipient_id, movement_date, note, created_by)
    select 'dept_issue', basket_id, qty, a.department_id, p_recipient, p_date, nullif(btrim(coalesce(p_note, '')), ''), a.id from _lines;
end $$;

-- US-08: receive into central stock; a department return does not touch that department's stock
create function private.receive(p_source text, p_department bigint, p_date date, p_lines jsonb, p_note text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare a public.app_users; v_code text;
begin
  a := private.require_admin();
  if p_source is null or p_source not in ('dept_return', 'new', 'repaired', 'other') then perform private.fail('กรุณาเลือกแหล่งที่มา'); end if;
  if p_source = 'dept_return' and p_department is null then perform private.fail('กรุณาเลือกแผนกที่คืน'); end if;
  if p_date is null then perform private.fail('กรุณาระบุวันที่รับเข้า'); end if;
  create temp table if not exists _lines (basket_id bigint, qty int) on commit drop;
  truncate _lines;
  insert into _lines select * from private.norm_lines(p_lines);
  perform private.lock_baskets(array(select basket_id from _lines));
  select b.code into v_code from public.baskets b join _lines l on l.basket_id = b.id where not b.active limit 1;
  if v_code is not null then perform private.fail(v_code || ' ปิดการใช้งานแล้ว'); end if;
  insert into public.movements (type, basket_id, qty, department_id, source, movement_date, note, created_by)
    select 'receive', basket_id, qty, case when p_source = 'dept_return' then p_department end, p_source, p_date,
           nullif(btrim(coalesce(p_note, '')), ''), a.id from _lines;
end $$;

-- write off lost / damaged central stock; never eats into pending reservations
create function private.adjust_out(p_basket bigint, p_qty int, p_note text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare a public.app_users; avail int; v_code text;
begin
  a := private.require_admin();
  if coalesce(btrim(p_note), '') = '' then perform private.fail('กรุณาระบุสาเหตุ (หาย/เสีย)'); end if;
  if p_qty is null or p_qty <= 0 then perform private.fail('จำนวนต้องเป็นจำนวนเต็มมากกว่า 0'); end if;
  perform private.lock_baskets(array[p_basket]);
  avail := greatest(0, private.central_on_hand(p_basket) - private.reserved(p_basket));
  if p_qty > avail then
    select code into v_code from public.baskets where id = p_basket;
    perform private.fail(v_code || ' ตัดจ่ายได้สูงสุด ' || avail || ' ใบ (ส่วนที่เหลือถูกจองรออนุมัติ)');
  end if;
  insert into public.movements (type, basket_id, qty, movement_date, note, created_by)
    values ('adjust_out', p_basket, p_qty, private.bkk_today(), btrim(p_note), a.id);
end $$;

-- master data (admin)
create function private.save_basket(p_id bigint, p_code text, p_name text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare v_code text := upper(btrim(coalesce(p_code, '')));
begin
  perform private.require_admin();
  if coalesce(btrim(p_name), '') = '' then perform private.fail('กรุณาระบุชื่อตะกร้า'); end if;
  if p_id is null then
    if v_code = '' then perform private.fail('กรุณาระบุรหัสตะกร้า'); end if;
    if exists (select 1 from public.baskets where code = v_code) then perform private.fail('รหัส ' || v_code || ' มีอยู่แล้ว'); end if;
    insert into public.baskets (code, name) values (v_code, btrim(p_name));
  else
    update public.baskets set name = btrim(p_name) where id = p_id;
  end if;
end $$;

create function private.set_active(p_table text, p_id bigint, p_active boolean) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare a public.app_users;
begin
  a := private.require_admin();
  case p_table
    when 'baskets' then update public.baskets set active = p_active where id = p_id;
    when 'departments' then update public.departments set active = p_active where id = p_id;
    when 'recipients' then update public.recipients set active = p_active where id = p_id;
    else perform private.fail('ไม่รู้จักรายการ');
  end case;
end $$;

create function private.set_user_active(p_user uuid, p_active boolean) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare a public.app_users;
begin
  a := private.require_admin();
  if p_user = a.id and not p_active then perform private.fail('ปิดการใช้งานบัญชีของตัวเองไม่ได้'); end if;
  update public.app_users set active = p_active where id = p_user;
end $$;

create function private.add_named(p_table text, p_name text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare v text := btrim(coalesce(p_name, ''));
begin
  perform private.require_admin();
  if v = '' then perform private.fail('กรุณาระบุชื่อ'); end if;
  if p_table = 'departments' then
    if exists (select 1 from public.departments where name = v) then perform private.fail('แผนก ' || v || ' มีอยู่แล้ว'); end if;
    insert into public.departments (name) values (v);
  elsif p_table = 'recipients' then
    if exists (select 1 from public.recipients where name = v) then perform private.fail('ผู้รับปลายทาง ' || v || ' มีอยู่แล้ว'); end if;
    insert into public.recipients (name) values (v);
  else perform private.fail('ไม่รู้จักรายการ'); end if;
end $$;

-- ---------------------------------------------------------------- read-side aggregates

-- per basket: on hand / reserved / available / at departments (anyone signed in)
create function private.basket_balances() returns table (
  basket_id bigint, code text, name text, active boolean, on_hand int, reserved int, available int, at_departments int)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_active_user() then perform private.fail('กรุณาเข้าสู่ระบบใหม่'); end if;
  return query
  select b.id, b.code, b.name, b.active, private.central_on_hand(b.id), private.reserved(b.id),
         private.central_on_hand(b.id) - private.reserved(b.id),
         coalesce((select sum(case m.type when 'approve_issue' then m.qty else -m.qty end)
                   from public.movements m where m.basket_id = b.id and m.type in ('approve_issue', 'dept_issue')), 0)::int
  from public.baskets b order by b.code;
end $$;

-- per department & basket stock: a department sees only itself, admin sees all
create function private.dept_stock() returns table (department_id bigint, basket_id bigint, on_hand int, received int, issued int)
language plpgsql stable security definer set search_path = '' as $$
declare a public.app_users;
begin
  a := private.actor();
  if a.id is null then perform private.fail('กรุณาเข้าสู่ระบบใหม่'); end if;
  return query
  select m.department_id, m.basket_id,
         sum(case m.type when 'approve_issue' then m.qty else -m.qty end)::int,
         sum(case m.type when 'approve_issue' then m.qty else 0 end)::int,
         sum(case m.type when 'dept_issue' then m.qty else 0 end)::int
  from public.movements m
  where m.type in ('approve_issue', 'dept_issue') and (a.role = 'admin' or m.department_id = a.department_id)
  group by 1, 2;
end $$;

-- display names (no emails) so department screens can show who approved what
create function private.user_names() returns table (id uuid, full_name text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_active_user() then return; end if;
  return query select u.id, u.full_name from public.app_users u;
end $$;

-- ---------------------------------------------------------------- public API (invoker wrappers)

create function public.create_booking(p_need_date date, p_lines jsonb, p_note text default null) returns jsonb
language sql security invoker set search_path = '' as $$ select private.create_booking(p_need_date, p_lines, p_note) $$;
create function public.cancel_booking(p_booking bigint) returns void
language sql security invoker set search_path = '' as $$ select private.cancel_booking(p_booking) $$;
create function public.approve_booking(p_booking bigint) returns void
language sql security invoker set search_path = '' as $$ select private.approve_booking(p_booking) $$;
create function public.reject_booking(p_booking bigint, p_reason text) returns void
language sql security invoker set search_path = '' as $$ select private.reject_booking(p_booking, p_reason) $$;
create function public.dept_issue(p_recipient bigint, p_date date, p_lines jsonb, p_note text default null) returns void
language sql security invoker set search_path = '' as $$ select private.dept_issue(p_recipient, p_date, p_lines, p_note) $$;
create function public.receive_baskets(p_source text, p_department bigint, p_date date, p_lines jsonb, p_note text default null) returns void
language sql security invoker set search_path = '' as $$ select private.receive(p_source, p_department, p_date, p_lines, p_note) $$;
create function public.adjust_out(p_basket bigint, p_qty int, p_note text) returns void
language sql security invoker set search_path = '' as $$ select private.adjust_out(p_basket, p_qty, p_note) $$;
create function public.save_basket(p_id bigint, p_code text, p_name text) returns void
language sql security invoker set search_path = '' as $$ select private.save_basket(p_id, p_code, p_name) $$;
create function public.set_active(p_table text, p_id bigint, p_active boolean) returns void
language sql security invoker set search_path = '' as $$ select private.set_active(p_table, p_id, p_active) $$;
create function public.set_user_active(p_user uuid, p_active boolean) returns void
language sql security invoker set search_path = '' as $$ select private.set_user_active(p_user, p_active) $$;
create function public.add_named(p_table text, p_name text) returns void
language sql security invoker set search_path = '' as $$ select private.add_named(p_table, p_name) $$;
create function public.basket_balances() returns table (
  basket_id bigint, code text, name text, active boolean, on_hand int, reserved int, available int, at_departments int)
language sql stable security invoker set search_path = '' as $$ select * from private.basket_balances() $$;
create function public.dept_stock() returns table (department_id bigint, basket_id bigint, on_hand int, received int, issued int)
language sql stable security invoker set search_path = '' as $$ select * from private.dept_stock() $$;
create function public.user_names() returns table (id uuid, full_name text)
language sql stable security invoker set search_path = '' as $$ select * from private.user_names() $$;

-- execute rights: nothing for anon; signed-in users may call the public API, which re-checks the caller
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig, n.nspname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname in ('public', 'private') and p.prokind = 'f'
             and p.proname not in ('movements_immutable') loop
    execute format('revoke all on function %s from public, anon', f.sig);
    execute format('grant execute on function %s to authenticated', f.sig);
  end loop;
end $$;
