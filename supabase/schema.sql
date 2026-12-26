-- MeliusCommands website database setup
-- Run the whole script in Supabase Dashboard -> SQL Editor -> New query.
-- Safe to run once on a fresh project. Do not expose a service_role key in the website.

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default 'Minecraft player',
  created_at timestamptz not null default now(),
  constraint profiles_display_name_length check (char_length(display_name) between 1 and 40)
);

create table if not exists public.commands (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  description text not null default '',
  command_data jsonb not null,
  -- Original editor text, including # note lines. Not part of MeliusCommands JSON.
  source_text text not null default '',
  is_public boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint commands_name_length check (char_length(name) between 1 and 32),
  constraint commands_description_length check (char_length(description) <= 180),
  constraint commands_name_format check (name ~ '^[A-Za-z0-9_-]+$'),
  constraint commands_data_object check (jsonb_typeof(command_data) = 'object'),
  constraint commands_data_root_id check (command_data ? 'id' and command_data->>'id' = name)
);

create index if not exists commands_user_id_idx on public.commands(user_id);
create index if not exists commands_public_created_idx on public.commands(is_public, created_at desc) where is_public = true;
create index if not exists commands_public_name_idx on public.commands(lower(name)) where is_public = true;

alter table public.profiles enable row level security;
alter table public.commands enable row level security;

drop policy if exists "Profiles are readable for creator labels" on public.profiles;
create policy "Profiles are readable for creator labels"
on public.profiles for select
to anon, authenticated
using (true);

drop policy if exists "Users can create their own profile" on public.profiles;
create policy "Users can create their own profile"
on public.profiles for insert
to authenticated
with check (id = (select auth.uid()));

drop policy if exists "Users can update their own profile" on public.profiles;
create policy "Users can update their own profile"
on public.profiles for update
to authenticated
using (id = (select auth.uid()))
with check (id = (select auth.uid()));

drop policy if exists "Read own commands and public commands" on public.commands;
create policy "Read own commands and public commands"
on public.commands for select
to anon, authenticated
using (is_public = true or user_id = (select auth.uid()));

drop policy if exists "Insert own commands" on public.commands;
create policy "Insert own commands"
on public.commands for insert
to authenticated
with check (user_id = (select auth.uid()));

drop policy if exists "Update own commands only" on public.commands;
create policy "Update own commands only"
on public.commands for update
to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

drop policy if exists "Delete own commands only" on public.commands;
create policy "Delete own commands only"
on public.commands for delete
to authenticated
using (user_id = (select auth.uid()));

-- Create a profile automatically when an auth account is created.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    coalesce(nullif(left(new.raw_user_meta_data ->> 'display_name', 40), ''), 'Minecraft player')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute procedure public.handle_new_user();

grant usage on schema public to anon, authenticated;
grant select on public.profiles to anon, authenticated;
grant insert, update on public.profiles to authenticated;
grant select on public.commands to anon, authenticated;
grant insert, update, delete on public.commands to authenticated;

-- Important: RLS is the security boundary. The public gallery query filters is_public=true,
-- but the policy independently prevents private rows being read by other accounts.

-- Upgrade existing installations created before editor notes were stored.
alter table public.commands add column if not exists source_text text not null default '';
