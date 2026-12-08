-- Security checks for a scratch database that already has tests/auth_stub.sql
-- and supabase/schema.sql. Never run this on Jun's real project.
-- The script stops on the first failed check.

do $$
begin
  if current_database() <> 'seisan_rls_test' then
    raise exception 'Refusing to run outside seisan_rls_test (current: %)', current_database();
  end if;
end $$;

set role supabase_auth_admin;

insert into auth.users (id, email, raw_user_meta_data) values
  ('11111111-1111-4111-8111-111111111111', 'mia@school.test', '{"display_name":"Mia Santos","role":"admin"}'),
  ('22222222-2222-4222-8222-222222222222', 'jun@school.test', '{"display_name":"Jun"}');

reset role;

do $$
declare
  mia_role text;
  mia_name text;
begin
  select role, display_name into mia_role, mia_name
  from public.profiles
  where id = '11111111-1111-4111-8111-111111111111';

  if mia_role is distinct from 'student' then
    raise exception 'metadata role was trusted: %', mia_role;
  end if;
  if mia_name is distinct from 'Mia Santos' then
    raise exception 'display name not copied: %', mia_name;
  end if;
  if (select count(*) from public.profiles) <> 2 then
    raise exception 'expected 2 profiles';
  end if;
end $$;

-- Postgres (the SQL editor) may promote an account. The app roles may not.
update public.profiles
set role = 'admin'
where id = '22222222-2222-4222-8222-222222222222';

do $$
begin
  if (select role from public.profiles where id = '22222222-2222-4222-8222-222222222222') <> 'admin' then
    raise exception 'SQL editor could not set admin';
  end if;
end $$;

-- Even a full update grant must not let the API roles change role.
grant update on public.profiles to authenticated, service_role;

begin;
select set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);
set local role authenticated;
do $$
begin
  update public.profiles
  set role = 'admin'
  where id = '11111111-1111-4111-8111-111111111111';
  raise exception 'student self-promote succeeded';
exception
  when others then
    if sqlerrm ilike '%self-promote succeeded%' then
      raise;
    end if;
end $$;
rollback;

begin;
select set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);
set local role service_role;
do $$
begin
  update public.profiles
  set role = 'admin'
  where id = '11111111-1111-4111-8111-111111111111';
  raise exception 'service role self-promote succeeded';
exception
  when others then
    if sqlerrm ilike '%service role self-promote succeeded%' then
      raise;
    end if;
end $$;
rollback;

revoke update on public.profiles from authenticated, service_role;
grant update (display_name) on public.profiles to authenticated;

insert into public.study_progress (user_id, knowledge_type, answers, review_ids, category_stats)
values ('22222222-2222-4222-8222-222222222222', 'common', '{"9":"ア"}', '[]', '[]');

begin;
select set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);
set local role authenticated;

update public.profiles
set display_name = 'Mia S.'
where id = '11111111-1111-4111-8111-111111111111';

do $$
declare
  n int;
begin
  if (select display_name from public.profiles where id = '11111111-1111-4111-8111-111111111111') <> 'Mia S.' then
    raise exception 'student could not rename themselves';
  end if;
  if (select count(*) from public.profiles) <> 1 then
    raise exception 'student can see other profiles';
  end if;

  insert into public.study_progress (user_id, knowledge_type, answers, review_ids, category_stats)
  values ('11111111-1111-4111-8111-111111111111', 'senmon', '{"1":"ウ"}', '[1]', '[{"category":"1","total":1,"answered":1,"correct":1}]');

  insert into public.cbt_attempts (
    user_id, client_attempt_id, finished_at, duration_seconds, score, total, passed, area_breakdown, detail
  ) values (
    '11111111-1111-4111-8111-111111111111', 'cbt-1', '2026-12-08T01:00:00Z', 600, 24, 40, true,
    '{"senmon":{"correct":18,"total":25},"common":{"correct":6,"total":15},"categories":[]}',
    '{"ids":[1],"answers":{"1":"ウ"},"flags":[]}'
  );

  begin
    insert into public.study_progress (user_id, knowledge_type, answers)
    values ('22222222-2222-4222-8222-222222222222', 'senmon', '{}');
    raise exception 'student inserted another student row';
  exception
    when others then
      if sqlerrm ilike '%another student row%' then
        raise;
      end if;
  end;

  update public.study_progress
  set answers = '{"9":"イ"}'
  where user_id = '22222222-2222-4222-8222-222222222222';
  get diagnostics n = row_count;
  if n <> 0 then
    raise exception 'student updated another student';
  end if;

  begin
    delete from public.cbt_attempts where user_id = '11111111-1111-4111-8111-111111111111';
    raise exception 'student deleted a CBT attempt';
  exception
    when insufficient_privilege then
      null;
    when others then
      if sqlerrm ilike '%deleted a CBT attempt%' then
        raise;
      end if;
  end;

  if (select last_seen_at from public.profiles where id = '11111111-1111-4111-8111-111111111111') is null then
    raise exception 'study save did not stamp last_seen_at';
  end if;
end $$;

rollback;

-- Put the student's rows back outside the rolled-back transaction, as the student.
begin;
select set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);
set local role authenticated;
insert into public.study_progress (user_id, knowledge_type, answers, review_ids, category_stats)
values ('11111111-1111-4111-8111-111111111111', 'senmon', '{"1":"ウ"}', '[1]', '[]');
insert into public.cbt_attempts (
  user_id, client_attempt_id, finished_at, duration_seconds, score, total, passed, area_breakdown, detail
) values (
  '11111111-1111-4111-8111-111111111111', 'cbt-1', '2026-12-08T01:00:00Z', 600, 30, 40, true, '{}', '{}'
);
commit;

begin;
select set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);
set local role authenticated;
do $$
begin
  if (select count(*) from public.study_progress) <> 1 then
    raise exception 'student study visibility is wrong';
  end if;
  if (select count(*) from public.cbt_attempts) <> 1 then
    raise exception 'student CBT visibility is wrong';
  end if;
end $$;
rollback;

begin;
select set_config('request.jwt.claim.sub', '22222222-2222-4222-8222-222222222222', true);
set local role authenticated;
do $$
begin
  if (select count(*) from public.profiles) <> 2 then
    raise exception 'admin cannot see every profile';
  end if;
  if (select count(*) from public.study_progress) <> 2 then
    raise exception 'admin cannot see every study row';
  end if;
  if (select count(*) from public.cbt_attempts) <> 1 then
    raise exception 'admin cannot see student CBT';
  end if;
  if (select score from public.cbt_attempts) <> 30 then
    raise exception 'admin read the wrong score';
  end if;
end $$;
rollback;

begin;
set local role anon;
do $$
begin
  begin
    perform 1 from public.profiles;
    raise exception 'anon read profiles';
  exception
    when insufficient_privilege then
      null;
    when others then
      if sqlerrm ilike '%anon read profiles%' then
        raise;
      end if;
  end;
end $$;
rollback;

select 'RLS TESTS PASSED' as result;
