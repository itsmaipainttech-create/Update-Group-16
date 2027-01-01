-- ZACAST SmartAttend database setup
-- Supabase: SQL Editor > New query > paste everything > Run

-- stops if students are already registered, so nothing is lost
do $$ declare n int := 0; begin
  if to_regclass('public.students') is not null then
    execute 'select count(*) from public.students' into n;
  end if;
  if n > 0 then raise exception 'Students already exist. Do not run this again.'; end if;
end $$;
drop table if exists public.attendance, public.webauthn_challenges, public.fingerprints,
  public.students, public.departments, public.settings, public.admins cascade;
drop function if exists public.record_face, public.save_attendance, public.is_admin;

create table public.admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);

create table public.departments (
  id uuid primary key default gen_random_uuid(),
  name text not null unique
);
insert into public.departments (name) values ('Computer Science');

create table public.students (
  id uuid primary key default gen_random_uuid(),
  admission_number text not null unique,
  full_name text not null,
  gender text not null check (gender in ('Male','Female')),
  department text not null default 'Computer Science'
    references public.departments(name) on update cascade,
  level text,
  phone text,
  photo text,
  face_data float8[] check (face_data is null or cardinality(face_data) = 128),
  consent boolean not null default false,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.fingerprints (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id) on delete cascade,
  credential_id text not null unique,
  public_key text not null,
  counter bigint not null default 0,
  created_at timestamptz not null default now()
);

-- one-time codes used while checking a fingerprint (server only)
create table public.webauthn_challenges (
  id uuid primary key default gen_random_uuid(),
  challenge text not null,
  student_id uuid references public.students(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table public.settings (
  id int primary key default 1 check (id = 1),
  start_time time not null default '07:00',
  late_time time not null default '08:00',
  closing_time time not null default '16:00',
  work_days int[] not null default '{1,2,3,4,5}',  -- 1 = Monday
  latitude float8,
  longitude float8,
  radius_m int not null default 300,
  face_threshold float8 not null default 0.5
);
insert into public.settings (id) values (1);

create table public.attendance (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id) on delete cascade,
  date date not null,
  time_in timestamptz,
  time_out timestamptz,
  status text not null check (status in ('Early','Late')),
  method_in text check (method_in in ('Face','Fingerprint','Manual')),
  method_out text check (method_out in ('Face','Fingerprint','Manual')),
  note text,
  unique (student_id, date)
);

create function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;

-- saves sign in or sign out (called only by the functions and server)
create function public.save_attendance(p_student uuid, p_action text, p_method text)
returns json language plpgsql security definer set search_path = '' as $$
declare
  s public.students; cfg public.settings; a public.attendance;
  local_now timestamp := now() at time zone 'Africa/Lagos';
  today date; t time; result text := 'ok';
begin
  today := local_now::date; t := local_now::time;
  select * into s from public.students where id = p_student and active;
  if not found then return json_build_object('result','not_found'); end if;
  select * into cfg from public.settings where id = 1;
  if not (extract(isodow from local_now)::int = any(cfg.work_days)) then
    return json_build_object('result','not_work_day');
  end if;
  select * into a from public.attendance where student_id = s.id and date = today;

  if p_action = 'in' then
    if a.id is not null then result := 'already';
    elsif t < cfg.start_time then return json_build_object('result','not_open');
    elsif t > cfg.closing_time then return json_build_object('result','closed');
    else
      insert into public.attendance (student_id, date, time_in, status, method_in)
      values (s.id, today, now(), case when t <= cfg.late_time then 'Early' else 'Late' end, p_method)
      on conflict (student_id, date) do nothing returning * into a;
      if a.id is null then result := 'already';
        select * into a from public.attendance where student_id = s.id and date = today;
      end if;
    end if;
  elsif p_action = 'out' then
    if a.id is null then return json_build_object('result','no_sign_in','name',s.full_name);
    elsif a.time_out is not null then result := 'already';
    else
      update public.attendance set time_out = now(), method_out = p_method
      where id = a.id returning * into a;
    end if;
  else
    return json_build_object('result','bad_action');
  end if;

  return json_build_object('result',result,'name',s.full_name,
    'gender',s.gender,'department',s.department,
    'admission_number',s.admission_number,'date',today,'day',trim(to_char(local_now,'Day')),
    'time_in',a.time_in,'time_out',a.time_out,'status',a.status,'method',p_method);
end $$;

-- face attendance: matching is done here so face data stays private
create function public.record_face(p_face float8[], p_action text,
  p_lat float8 default null, p_lng float8 default null)
returns json language plpgsql security definer set search_path = '' as $$
declare cfg public.settings; sid uuid; dist float8;
begin
  if coalesce(cardinality(p_face),0) <> 128 then return json_build_object('result','not_found'); end if;
  select * into cfg from public.settings where id = 1;
  if cfg.latitude is not null and cfg.longitude is not null then
    if p_lat is null or p_lng is null then return json_build_object('result','no_location'); end if;
    if 6371000 * 2 * asin(least(1, sqrt(
         power(sin(radians(p_lat - cfg.latitude)/2),2) +
         cos(radians(cfg.latitude)) * cos(radians(p_lat)) *
         power(sin(radians(p_lng - cfg.longitude)/2),2)))) > cfg.radius_m then
      return json_build_object('result','outside');
    end if;
  end if;
  select s.id, (select sqrt(sum(power(x.a - x.b, 2))) from unnest(s.face_data, p_face) as x(a,b))
    into sid, dist
    from public.students s where s.active and s.face_data is not null
    order by 2 limit 1;
  if sid is null or dist is null or dist > cfg.face_threshold then
    return json_build_object('result','not_found');
  end if;
  return public.save_attendance(sid, p_action, 'Face');
end $$;

revoke execute on function public.save_attendance(uuid,text,text) from public, anon, authenticated;
grant execute on function public.save_attendance(uuid,text,text) to service_role;
grant execute on function public.record_face(float8[],text,float8,float8) to anon, authenticated;

alter table public.admins enable row level security;
alter table public.departments enable row level security;
alter table public.students enable row level security;
alter table public.fingerprints enable row level security;
alter table public.webauthn_challenges enable row level security;
alter table public.settings enable row level security;
alter table public.attendance enable row level security;

create policy "see own admin row" on public.admins for select to authenticated using (user_id = auth.uid());
create policy "admin departments" on public.departments for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "admin students" on public.students for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "admin fingerprints" on public.fingerprints for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "admin attendance" on public.attendance for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "read settings" on public.settings for select to anon, authenticated using (true);
create policy "admin settings" on public.settings for update to authenticated using (public.is_admin()) with check (public.is_admin());

grant select, insert, update, delete on all tables in schema public to authenticated, service_role;
grant select on public.settings to anon;
