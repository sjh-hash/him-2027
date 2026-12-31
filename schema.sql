-- Meletao database setup. Run once in Supabase: SQL Editor → New query → paste → Run.

-- 1) one flexible "documents" table (groups, plans, check-ins, comments, reactions...)
create table if not exists public.docs (
  path        text primary key,
  group_code  text generated always as (split_part(path, '/', 2)) stored,
  data        jsonb not null default '{}'::jsonb,
  updated_at  timestamptz not null default now()
);
create index if not exists docs_group_idx on public.docs (group_code);
alter table public.docs enable row level security;
alter table public.docs replica identity full;

-- 2) display names
create table if not exists public.profiles (
  id   uuid primary key references auth.users(id) on delete cascade,
  name text not null
);
alter table public.profiles enable row level security;
drop policy if exists profiles_self_select on public.profiles;
drop policy if exists profiles_self_write  on public.profiles;
drop policy if exists profiles_self_update on public.profiles;
create policy profiles_self_select on public.profiles for select to authenticated using (id = auth.uid());
create policy profiles_self_write  on public.profiles for insert to authenticated with check (id = auth.uid());
create policy profiles_self_update on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- 3) helpers
create or replace function public.is_member(code text) returns boolean
language sql security definer stable set search_path = public as $$
  select exists (select 1 from public.docs where path = 'groups/' || code || '/members/' || auth.uid()::text)
$$;

-- lets someone check that a group code exists (and see its name) before joining
create or replace function public.peek_group(p_code text) returns jsonb
language sql security definer stable set search_path = public as $$
  select coalesce(
    (select jsonb_build_object('exists', true, 'name', d.data->>'name') from public.docs d where d.path = 'groups/' || lower(p_code)),
    jsonb_build_object('exists', false))
$$;

-- names of people you share a group with
create or replace function public.profile_names(ids uuid[]) returns table(id uuid, name text)
language sql security definer stable set search_path = public as $$
  select p.id, p.name from public.profiles p
  where p.id = any(ids) and (p.id = auth.uid() or exists (
    select 1 from public.docs a join public.docs b on a.group_code = b.group_code
    where a.path like 'groups/%/members/' || auth.uid()::text
      and b.path like 'groups/%/members/' || p.id::text))
$$;
grant execute on function public.is_member(text), public.peek_group(text), public.profile_names(uuid[]) to authenticated;

-- 4) who can do what with documents
drop policy if exists docs_select on public.docs;
drop policy if exists docs_insert on public.docs;
drop policy if exists docs_update on public.docs;
drop policy if exists docs_delete on public.docs;
create policy docs_select on public.docs for select to authenticated using (public.is_member(group_code));
create policy docs_insert on public.docs for insert to authenticated with check (
     path = 'groups/' || group_code                                          -- start a new group
  or path = 'groups/' || group_code || '/members/' || auth.uid()::text       -- join a group
  or (public.is_member(group_code) and (path !~ '/(checkins|members)/' or path like '%/' || auth.uid()::text))
);
create policy docs_update on public.docs for update to authenticated
  using      (public.is_member(group_code) and (path !~ '/(checkins|members)/' or path like '%/' || auth.uid()::text))
  with check (public.is_member(group_code) and (path !~ '/(checkins|members)/' or path like '%/' || auth.uid()::text));
create policy docs_delete on public.docs for delete to authenticated
  using (public.is_member(group_code) and (path !~ '/(checkins|members)/' or path like '%/' || auth.uid()::text));

-- 5) live updates
do $$ begin
  alter publication supabase_realtime add table public.docs;
exception when duplicate_object then null; end $$;

-- 6) voice notes
insert into storage.buckets (id, name, public) values ('voice', 'voice', true) on conflict (id) do nothing;
drop policy if exists voice_upload on storage.objects;
create policy voice_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'voice' and (storage.foldername(name))[1] = auth.uid()::text);
