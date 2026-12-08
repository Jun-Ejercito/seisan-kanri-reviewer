-- 生産管理 知識 Reviewer — student accounts and teacher progress.
-- Run this once in the Supabase SQL editor (Dashboard → SQL → New query).
-- Safe to run again on the same project: objects are replaced, data is kept.
--
-- The anon / publishable key can only do what these policies allow.
-- Students read and write their own rows. Only profiles.role = 'admin'
-- can read every student. Nothing in the browser can set that role.

create schema if not exists private;

revoke all on schema private from public;
grant usage on schema private to authenticated;

-- The auth service inserts into auth.users and must be allowed to fire the
-- profile trigger. This role already exists on every Supabase project.
grant usage on schema private to supabase_auth_admin;

grant usage on schema public to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Profiles. One row per login. role is student unless the SQL editor says otherwise.
-- ---------------------------------------------------------------------------

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null,
  role text not null default 'student',
  email text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_seen_at timestamptz,
  constraint profiles_display_name_len check (char_length(btrim(display_name)) between 1 and 60),
  constraint profiles_display_name_plain check (display_name !~ '[<>]'),
  constraint profiles_role_known check (role in ('student', 'admin'))
);

create or replace function private.guard_profile()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.role is distinct from 'student'
       and current_user in ('anon', 'authenticated', 'authenticator', 'service_role') then
      raise exception 'cannot choose an account role';
    end if;
    return new;
  end if;

  if new.id is distinct from old.id then
    raise exception 'profile id cannot be changed';
  end if;

  if (new.role is distinct from old.role
      or new.email is distinct from old.email
      or new.created_at is distinct from old.created_at)
     and current_user in ('anon', 'authenticated', 'authenticator', 'service_role') then
    raise exception 'this profile field cannot be changed from the app';
  end if;

  return new;
end;
$$;

create or replace function private.set_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at := pg_catalog.now();
  return new;
end;
$$;

-- Last activity is stamped by the database, not by a time the browser sends.
create or replace function private.touch_last_seen()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is distinct from new.user_id then
    return new;
  end if;

  update public.profiles
  set last_seen_at = pg_catalog.now()
  where id = new.user_id;

  return new;
end;
$$;

create or replace function private.handle_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  nm text;
begin
  if tg_op = 'INSERT' then
    nm := pg_catalog.btrim(coalesce(new.raw_user_meta_data ->> 'display_name', ''));
    nm := pg_catalog.regexp_replace(nm, '[<>]', '', 'g');
    if nm = '' then
      nm := pg_catalog.split_part(coalesce(new.email, 'student'), '@', 1);
    end if;
    nm := pg_catalog.btrim(pg_catalog.regexp_replace(nm, '[<>]', '', 'g'));
    if nm = '' then
      nm := 'Student';
    end if;
    nm := pg_catalog.left(nm, 60);

    insert into public.profiles (id, display_name, role, email)
    values (new.id, nm, 'student', nullif(pg_catalog.btrim(new.email), ''))
    on conflict (id) do nothing;

    return new;
  end if;

  if tg_op = 'UPDATE' then
    update public.profiles
    set email = nullif(pg_catalog.btrim(new.email), '')
    where id = new.id;
    return new;
  end if;

  return new;
end;
$$;

create or replace function public.touch_my_presence()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    raise exception 'not authenticated';
  end if;

  update public.profiles
  set last_seen_at = pg_catalog.now()
  where id = (select auth.uid());
end;
$$;

revoke all on function private.guard_profile() from public;
revoke all on function private.set_updated_at() from public;
revoke all on function private.touch_last_seen() from public;
revoke all on function private.handle_auth_user() from public;
revoke all on function public.touch_my_presence() from public;

grant execute on function private.guard_profile() to authenticated, service_role;
grant execute on function private.set_updated_at() to authenticated, service_role;
grant execute on function private.touch_last_seen() to authenticated;
grant execute on function private.handle_auth_user() to supabase_auth_admin;
grant execute on function public.touch_my_presence() to authenticated;

drop trigger if exists profiles_guard on public.profiles;
create trigger profiles_guard
  before insert or update on public.profiles
  for each row execute function private.guard_profile();

drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function private.set_updated_at();

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_auth_user();

drop trigger if exists on_auth_user_email on auth.users;
create trigger on_auth_user_email
  after update of email on auth.users
  for each row execute function private.handle_auth_user();

-- ---------------------------------------------------------------------------
-- Study progress. One row per student per section (専門 / 共通).
-- ---------------------------------------------------------------------------

create table if not exists public.study_progress (
  user_id uuid not null references public.profiles (id) on delete cascade,
  knowledge_type text not null,
  answers jsonb not null default '{}'::jsonb,
  review_ids jsonb not null default '[]'::jsonb,
  category_stats jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, knowledge_type),
  constraint study_progress_type check (knowledge_type in ('senmon', 'common')),
  constraint study_progress_answers_object check (jsonb_typeof(answers) = 'object'),
  constraint study_progress_review_array check (jsonb_typeof(review_ids) = 'array'),
  constraint study_progress_stats_array check (jsonb_typeof(category_stats) = 'array'),
  constraint study_progress_answers_size check (octet_length(answers::text) <= 100000),
  constraint study_progress_review_size check (octet_length(review_ids::text) <= 50000),
  constraint study_progress_stats_size check (octet_length(category_stats::text) <= 100000)
);

drop trigger if exists study_progress_set_updated_at on public.study_progress;
create trigger study_progress_set_updated_at
  before insert or update on public.study_progress
  for each row execute function private.set_updated_at();

drop trigger if exists study_progress_touch on public.study_progress;
create trigger study_progress_touch
  after insert or update on public.study_progress
  for each row execute function private.touch_last_seen();

-- ---------------------------------------------------------------------------
-- CBT attempts. One row each time a student submits a mock exam.
-- ---------------------------------------------------------------------------

create table if not exists public.cbt_attempts (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  client_attempt_id text not null,
  started_at timestamptz,
  finished_at timestamptz not null default now(),
  duration_seconds integer not null,
  score integer not null,
  total integer not null,
  passed boolean not null,
  auto_submitted boolean not null default false,
  area_breakdown jsonb not null default '{}'::jsonb,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  constraint cbt_attempts_client_id_len check (char_length(client_attempt_id) between 1 and 80),
  constraint cbt_attempts_score_range check (score >= 0 and total > 0 and score <= total),
  constraint cbt_attempts_duration check (duration_seconds >= 0 and duration_seconds <= 86400),
  constraint cbt_attempts_area_object check (jsonb_typeof(area_breakdown) = 'object'),
  constraint cbt_attempts_detail_object check (jsonb_typeof(detail) = 'object'),
  constraint cbt_attempts_area_size check (octet_length(area_breakdown::text) <= 100000),
  constraint cbt_attempts_detail_size check (octet_length(detail::text) <= 200000),
  constraint cbt_attempts_user_client_unique unique (user_id, client_attempt_id)
);

create index if not exists cbt_attempts_user_finished_idx
  on public.cbt_attempts (user_id, finished_at desc);

create index if not exists cbt_attempts_finished_idx
  on public.cbt_attempts (finished_at desc);

drop trigger if exists cbt_attempts_touch on public.cbt_attempts;
create trigger cbt_attempts_touch
  after insert on public.cbt_attempts
  for each row execute function private.touch_last_seen();

-- ---------------------------------------------------------------------------
-- Who is an admin. Read from profiles, never from editable user metadata.
-- ---------------------------------------------------------------------------

create or replace function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles
    where id = (select auth.uid())
      and role = 'admin'
  );
$$;

revoke all on function private.is_admin() from public;
grant execute on function private.is_admin() to authenticated;

-- ---------------------------------------------------------------------------
-- API access. New Supabase projects do not expose tables until you GRANT.
-- anon (logged out) gets nothing. authenticated gets only the columns below.
-- ---------------------------------------------------------------------------

revoke all on table public.profiles from anon, authenticated;
revoke all on table public.study_progress from anon, authenticated;
revoke all on table public.cbt_attempts from anon, authenticated;

grant select on table public.profiles to authenticated;
grant update (display_name) on table public.profiles to authenticated;

grant select, insert, update, delete on table public.study_progress to authenticated;
grant select, insert on table public.cbt_attempts to authenticated;

grant usage, select on sequence public.cbt_attempts_id_seq to authenticated;

alter table public.profiles enable row level security;
alter table public.profiles force row level security;
alter table public.study_progress enable row level security;
alter table public.study_progress force row level security;
alter table public.cbt_attempts enable row level security;
alter table public.cbt_attempts force row level security;

drop policy if exists profiles_select_own on public.profiles;
create policy profiles_select_own
  on public.profiles
  for select
  to authenticated
  using ((select auth.uid()) = id);

drop policy if exists profiles_select_admin on public.profiles;
create policy profiles_select_admin
  on public.profiles
  for select
  to authenticated
  using ((select private.is_admin()));

drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own
  on public.profiles
  for update
  to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

drop policy if exists study_select_own on public.study_progress;
create policy study_select_own
  on public.study_progress
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists study_select_admin on public.study_progress;
create policy study_select_admin
  on public.study_progress
  for select
  to authenticated
  using ((select private.is_admin()));

drop policy if exists study_insert_own on public.study_progress;
create policy study_insert_own
  on public.study_progress
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists study_update_own on public.study_progress;
create policy study_update_own
  on public.study_progress
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists study_delete_own on public.study_progress;
create policy study_delete_own
  on public.study_progress
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists cbt_select_own on public.cbt_attempts;
create policy cbt_select_own
  on public.cbt_attempts
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists cbt_select_admin on public.cbt_attempts;
create policy cbt_select_admin
  on public.cbt_attempts
  for select
  to authenticated
  using ((select private.is_admin()));

drop policy if exists cbt_insert_own on public.cbt_attempts;
create policy cbt_insert_own
  on public.cbt_attempts
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

comment on table public.profiles is 'Login profile. role is student unless changed in the SQL editor.';
comment on table public.study_progress is '専門 and 共通 answers, review list, and per-category counts.';
comment on table public.cbt_attempts is 'One submitted CBT mock exam. Students cannot update or delete rows.';

-- ---------------------------------------------------------------------------
-- Make Jun an admin. Run this by hand AFTER that account has signed up.
-- Do not commit a real email. Replace the address, then run only this
-- statement in the SQL editor (it uses the postgres role, which is allowed
-- to change role). The app cannot run this.
--
-- update public.profiles
-- set role = 'admin'
-- where id = (
--   select id from auth.users
--   where lower(email) = lower('jun@example.com')
-- );
--
-- Check:
-- select u.email, p.display_name, p.role
-- from public.profiles p
-- join auth.users u on u.id = p.id
-- where p.role = 'admin';
-- ---------------------------------------------------------------------------
