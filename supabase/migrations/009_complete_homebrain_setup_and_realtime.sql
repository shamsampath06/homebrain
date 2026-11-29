-- =====================================================================
-- Migration 009: Complete Idempotent HomeBrain Schema, Storage & Realtime
-- Safe to run on a fresh Supabase Free Tier project OR an existing one.
-- Preserves all existing data via IF NOT EXISTS / ON CONFLICT DO NOTHING.
-- =====================================================================

create extension if not exists pgcrypto;

-- 1. Enums (idempotent)
do $$ begin
  if not exists (select 1 from pg_type where typname = 'user_role') then
    create type public.user_role as enum ('Admin', 'Co-Admin', 'Parent', 'Member', 'Senior', 'Child');
  else
    begin alter type public.user_role add value if not exists 'Co-Admin' after 'Admin'; exception when others then null; end;
  end if;
end $$;

do $$ begin
  if not exists (select 1 from pg_type where typname = 'medicine_status') then
    create type public.medicine_status as enum ('Taken', 'Missed');
  end if;
end $$;

do $$ begin
  if not exists (select 1 from pg_type where typname = 'alert_status') then
    create type public.alert_status as enum ('Sent', 'Delivered', 'Cancelled', 'Logged');
  else
    begin alter type public.alert_status add value if not exists 'Logged'; exception when others then null; end;
  end if;
end $$;

-- 2. Core Household & User Tables
create table if not exists public.families (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  invite_code text unique,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.families add column if not exists invite_code text unique;
alter table public.families add column if not exists created_by uuid references auth.users(id) on delete set null;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  family_id uuid not null references public.families(id) on delete cascade,
  name text not null,
  email text not null,
  avatar_url text not null default '',
  family_name text not null default 'Family Household',
  role public.user_role not null default 'Member',
  relation text default 'Member',
  phone text default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.profiles add column if not exists relation text default 'Member';
alter table public.profiles add column if not exists phone text default '';

create table if not exists public.family_members (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  name text not null,
  relation text not null default 'Member',
  avatar text not null default '',
  role public.user_role not null default 'Member',
  phone text not null default '',
  email text not null default '',
  is_registered boolean default false,
  age integer,
  birthday date,
  preferences text,
  created_at timestamptz not null default now()
);
alter table public.family_members add column if not exists user_id uuid references auth.users(id) on delete set null;
alter table public.family_members add column if not exists is_registered boolean default false;
alter table public.family_members add column if not exists birthday date;
alter table public.family_members add column if not exists preferences text;

-- 3. Module 1: Calendar & Events + Reminders
create table if not exists public.events (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  title text not null,
  date date not null,
  time text not null default '09:00',
  category text not null default 'General',
  priority text default 'Medium',
  location text,
  description text,
  members_involved jsonb not null default '[]'::jsonb,
  reminder boolean not null default true,
  reminder_minutes_before integer,
  recurring text not null default 'None',
  is_personal boolean not null default false,
  user_id uuid references auth.users(id) on delete set null,
  created_by_name text,
  created_by_role text,
  last_modified_by_name text,
  last_modified_by_role text,
  last_modified_at timestamptz,
  rsvps jsonb default '{}'::jsonb,
  history jsonb default '[]'::jsonb,
  status text default 'confirmed',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.events add column if not exists priority text default 'Medium';
alter table public.events add column if not exists location text;
alter table public.events add column if not exists reminder_minutes_before integer;
alter table public.events add column if not exists is_personal boolean not null default false;
alter table public.events add column if not exists user_id uuid references auth.users(id) on delete set null;
alter table public.events add column if not exists created_by_name text;
alter table public.events add column if not exists created_by_role text;
alter table public.events add column if not exists last_modified_by_name text;
alter table public.events add column if not exists last_modified_by_role text;
alter table public.events add column if not exists last_modified_at timestamptz;
alter table public.events add column if not exists rsvps jsonb default '{}'::jsonb;
alter table public.events add column if not exists history jsonb default '[]'::jsonb;
alter table public.events add column if not exists status text default 'confirmed';

create table if not exists public.reminders (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  title text not null,
  category text not null default 'General',
  date_time timestamptz not null,
  priority text not null default 'Medium',
  completed boolean not null default false,
  assigned_member_name text not null default 'Family',
  event_id text,
  offset_minutes integer,
  is_personal boolean not null default false,
  user_id uuid references auth.users(id) on delete set null,
  created_by_name text,
  created_at timestamptz not null default now()
);
alter table public.reminders add column if not exists event_id text;
alter table public.reminders add column if not exists offset_minutes integer;
alter table public.reminders add column if not exists is_personal boolean not null default false;
alter table public.reminders add column if not exists user_id uuid references auth.users(id) on delete set null;
alter table public.reminders add column if not exists created_by_name text;

-- 4. Module 2: Document Vault
create table if not exists public.documents (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  title text not null,
  category text not null default 'General',
  upload_date date not null default current_date,
  file_type text not null default 'PDF',
  file_size text not null default '',
  file_url text not null default '',
  storage_path text,
  description text not null default '',
  summary_content text,
  uploader_name text not null default 'Family',
  expiry_date date,
  is_personal boolean not null default false,
  user_id uuid references auth.users(id) on delete set null,
  created_by_name text,
  created_at timestamptz not null default now()
);
alter table public.documents add column if not exists expiry_date date;
alter table public.documents add column if not exists is_personal boolean not null default false;
alter table public.documents add column if not exists user_id uuid references auth.users(id) on delete set null;
alter table public.documents add column if not exists created_by_name text;

-- 5. Module 3: Smart Grocery List
create table if not exists public.groceries (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  name text not null,
  category text not null default 'Pantry',
  quantity text not null default '1',
  notes text,
  is_purchased boolean not null default false,
  purchased_by text,
  purchased_at timestamptz,
  estimated_price numeric(12,2),
  assigned_member_id uuid references public.family_members(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.groceries add column if not exists estimated_price numeric(12,2);

create table if not exists public.grocery_history (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  grocery_id uuid references public.groceries(id) on delete set null,
  name text not null,
  category text not null,
  purchased_by text not null,
  purchased_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

-- 6. Module 4: Medicine Manager
create table if not exists public.medicines (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  name text not null,
  dosage text not null default '',
  timing text not null default 'Morning',
  frequency text not null default 'Daily',
  person_name text not null default 'Family',
  start_date date not null default current_date,
  end_date date,
  status text default 'Active',
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.medicines add column if not exists status text default 'Active';

create table if not exists public.medicine_logs (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  medicine_id uuid not null references public.medicines(id) on delete cascade,
  medicine_name text not null,
  person_name text not null,
  status public.medicine_status not null,
  timestamp timestamptz not null default now(),
  logged_by text not null
);

-- 7. Module 5: Expense & Bill Intelligence
create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  title text not null,
  amount numeric(12,2) not null check (amount >= 0),
  category text not null default 'Shopping',
  date date not null default current_date,
  payer text not null default 'Family',
  description text,
  receipt_url text,
  is_personal boolean not null default false,
  user_id uuid references auth.users(id) on delete set null,
  created_by_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.expenses add column if not exists is_personal boolean not null default false;
alter table public.expenses add column if not exists user_id uuid references auth.users(id) on delete set null;
alter table public.expenses add column if not exists created_by_name text;

create table if not exists public.bills (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  title text not null,
  amount numeric(12,2) not null check (amount >= 0),
  due_date date not null default current_date,
  category text not null default 'Utilities',
  is_paid boolean not null default false,
  paid_date date,
  paid_by text,
  recurring text not null default 'Monthly',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 8. Module 6: Family Knowledge + Knowledge Files + Family Timeline Memories
create table if not exists public.family_knowledge (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  title text not null,
  content text not null,
  category text not null default 'General',
  related_member_name text not null default 'Family',
  importance text not null default 'Info',
  created_date date not null default current_date,
  updated_at timestamptz not null default now()
);

create table if not exists public.knowledge_files (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  name text not null,
  folder_path text not null default '',
  storage_path text not null default '',
  mime_type text not null default '',
  size_bytes bigint not null default 0 check (size_bytes >= 0),
  is_folder boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.family_memories (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  title text not null,
  year integer not null default extract(year from now())::integer,
  date date not null default current_date,
  description text not null default '',
  photo_url text not null default '',
  photo_urls jsonb default '[]'::jsonb,
  document_urls jsonb default '[]'::jsonb,
  tagged_members jsonb default '[]'::jsonb,
  tags jsonb default '[]'::jsonb,
  album text,
  location text,
  added_by text not null default 'Family',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.family_memories add column if not exists photo_urls jsonb default '[]'::jsonb;
alter table public.family_memories add column if not exists document_urls jsonb default '[]'::jsonb;
alter table public.family_memories add column if not exists tagged_members jsonb default '[]'::jsonb;
alter table public.family_memories add column if not exists tags jsonb default '[]'::jsonb;
alter table public.family_memories add column if not exists album text;

-- 9. SOS Emergency + Chat History
create table if not exists public.emergency_contacts (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  name text not null,
  relation text not null,
  phone text not null,
  email text,
  is_primary boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.emergency_contacts add column if not exists email text;

create table if not exists public.emergency_logs (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  user_name text,
  timestamp timestamptz not null default now(),
  user_location text not null,
  latitude double precision,
  longitude double precision,
  accuracy_meters double precision,
  status text not null default 'Sent',
  recipients jsonb not null default '[]'::jsonb
);

create table if not exists public.emergency_sessions (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  initiated_by uuid not null references auth.users(id) on delete cascade,
  initiator_name text not null,
  status text not null default 'active' check (status in ('active', 'ended')),
  address text not null,
  latitude double precision not null,
  longitude double precision not null,
  accuracy_meters double precision,
  last_location_at timestamptz not null default now(),
  ended_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.emergency_notifications (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  session_id uuid not null references public.emergency_sessions(id) on delete cascade,
  recipient_user_id uuid not null references auth.users(id) on delete cascade,
  initiator_name text not null,
  address text not null,
  latitude double precision not null,
  longitude double precision not null,
  accuracy_meters double precision,
  last_location_at timestamptz not null default now(),
  status text not null default 'active' check (status in ('active', 'ended')),
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  sender text not null check (sender in ('user', 'assistant')),
  text text not null,
  attachments jsonb default '[]'::jsonb,
  grounding_sources jsonb default '[]'::jsonb,
  created_at timestamptz not null default now()
);

-- 10. Helper Functions & Auth Triggers
create or replace function public.current_family_id()
returns uuid
language sql
security definer
set search_path = public
stable
as $$
  select family_id from public.profiles where id = auth.uid() limit 1
$$;

create or replace function public.generate_family_invite_code()
returns text
language plpgsql
as $$
declare
  candidate text;
  exists_flag boolean;
begin
  loop
    candidate := 'HB-' || upper(substr(md5(gen_random_uuid()::text), 1, 6));
    select exists(select 1 from public.families where invite_code = candidate) into exists_flag;
    if not exists_flag then
      return candidate;
    end if;
  end loop;
end;
$$;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  target_family_id uuid;
  found_family_name text;
  user_invite_code text;
  user_name text;
  user_relation text;
  user_role text;
  new_code text;
begin
  user_invite_code := upper(trim(coalesce(new.raw_user_meta_data ->> 'invite_code', '')));
  user_name := coalesce(new.raw_user_meta_data ->> 'name', split_part(new.email, '@', 1));
  user_relation := coalesce(new.raw_user_meta_data ->> 'relation', 'Member');
  user_role := coalesce(new.raw_user_meta_data ->> 'role', 'Member');

  if user_invite_code <> '' then
    select id, name into target_family_id, found_family_name
    from public.families
    where upper(invite_code) = user_invite_code
    limit 1;
  end if;

  if target_family_id is null then
    new_code := public.generate_family_invite_code();
    found_family_name := coalesce(new.raw_user_meta_data ->> 'family_name', 'Family Household');
    insert into public.families (name, invite_code, created_by)
    values (found_family_name, new_code, new.id)
    returning id into target_family_id;
    user_role := 'Admin';
  end if;

  insert into public.profiles (id, family_id, name, email, avatar_url, role, relation, family_name)
  values (
    new.id, target_family_id, user_name, coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data ->> 'avatar_url', ''),
    user_role::public.user_role, user_relation, found_family_name
  )
  on conflict (id) do update set
    family_id = excluded.family_id,
    name = excluded.name,
    email = excluded.email,
    role = excluded.role,
    relation = excluded.relation,
    family_name = excluded.family_name,
    updated_at = now();

  insert into public.family_members (family_id, user_id, name, relation, role, email, is_registered)
  values (
    target_family_id, new.id, user_name, user_relation,
    user_role::public.user_role, coalesce(new.email, ''), true
  )
  on conflict do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- 11. Row Level Security (Household Isolation + Personal Privacy)
alter table public.families enable row level security;
drop policy if exists "families family access" on public.families;
create policy "families family access" on public.families
  for select using (id = public.current_family_id());

do $$
declare tbl text;
begin
  foreach tbl in array array[
    'profiles', 'family_members', 'groceries', 'grocery_history',
    'medicines', 'medicine_logs', 'bills', 'family_knowledge',
    'knowledge_files', 'emergency_contacts', 'emergency_logs',
    'family_memories', 'chat_messages'
  ] loop
    execute format('alter table public.%I enable row level security', tbl);
    execute format('drop policy if exists "%I family access" on public.%I', tbl, tbl);
    execute format(
      'create policy "%I family access" on public.%I for all using (family_id = public.current_family_id()) with check (family_id = public.current_family_id())',
      tbl, tbl
    );
  end loop;
end $$;

do $$
declare ptbl text;
begin
  foreach ptbl in array array['events', 'reminders', 'expenses', 'documents'] loop
    execute format('alter table public.%I enable row level security', ptbl);
    execute format('drop policy if exists "%I family access" on public.%I', ptbl, ptbl);
    execute format('drop policy if exists "%I personal and family access" on public.%I', ptbl, ptbl);
    execute format(
      'create policy "%I personal and family access" on public.%I for all using (family_id = public.current_family_id() and (is_personal = false or user_id = auth.uid() or user_id is null)) with check (family_id = public.current_family_id() and (is_personal = false or user_id = auth.uid() or user_id is null))',
      ptbl, ptbl
    );
  end loop;
end $$;

alter table public.emergency_sessions enable row level security;
alter table public.emergency_notifications enable row level security;
drop policy if exists "emergency sessions family access" on public.emergency_sessions;
create policy "emergency sessions family access" on public.emergency_sessions
  for all using (family_id = public.current_family_id())
  with check (family_id = public.current_family_id());
drop policy if exists "emergency notifications family access" on public.emergency_notifications;
create policy "emergency notifications family access" on public.emergency_notifications
  for all using (family_id = public.current_family_id())
  with check (family_id = public.current_family_id());

-- 12. Private Supabase Storage Bucket ("documents") + Household Folder RLS
insert into storage.buckets (id, name, public)
values ('documents', 'documents', false)
on conflict (id) do update set public = false;

drop policy if exists "family members can read documents" on storage.objects;
create policy "family members can read documents" on storage.objects
  for select using (
    bucket_id = 'documents'
    and (storage.foldername(name))[1] = public.current_family_id()::text
  );

drop policy if exists "family members can upload documents" on storage.objects;
create policy "family members can upload documents" on storage.objects
  for insert with check (
    bucket_id = 'documents'
    and (storage.foldername(name))[1] = public.current_family_id()::text
  );

drop policy if exists "family members can update documents" on storage.objects;
create policy "family members can update documents" on storage.objects
  for update using (
    bucket_id = 'documents'
    and (storage.foldername(name))[1] = public.current_family_id()::text
  );

drop policy if exists "family members can delete documents" on storage.objects;
create policy "family members can delete documents" on storage.objects
  for delete using (
    bucket_id = 'documents'
    and (storage.foldername(name))[1] = public.current_family_id()::text
  );

-- 13. Indexes for Fast Family Queries
create index if not exists idx_families_invite_code on public.families (upper(invite_code));
create index if not exists idx_family_members_family on public.family_members (family_id);
create index if not exists idx_events_family_date on public.events (family_id, date);
create index if not exists idx_reminders_family_date on public.reminders (family_id, date_time);
create index if not exists idx_documents_family_cat on public.documents (family_id, category);
create index if not exists idx_expenses_family_date on public.expenses (family_id, date);
create index if not exists idx_bills_family_due on public.bills (family_id, due_date);
create index if not exists idx_groceries_family on public.groceries (family_id);
create index if not exists idx_medicines_family on public.medicines (family_id);
create index if not exists idx_knowledge_family on public.family_knowledge (family_id);
create index if not exists idx_memories_family on public.family_memories (family_id, year desc, date desc);

-- 14. Enable Supabase Realtime Publication on All Household Tables (Replaces Continuous Polling)
do $$
declare rtbl text;
begin
  foreach rtbl in array array[
    'family_members', 'events', 'reminders', 'documents',
    'groceries', 'grocery_history', 'medicines', 'medicine_logs',
    'expenses', 'bills', 'family_knowledge', 'knowledge_files',
    'family_memories', 'emergency_contacts', 'emergency_logs',
    'emergency_sessions', 'emergency_notifications'
  ] loop
    begin
      execute format('alter table public.%I replica identity full', rtbl);
      execute format('alter publication supabase_realtime add table public.%I', rtbl);
    exception when duplicate_object then
      null;
    end;
  end loop;
end $$;

-- 15. Pre-seed Existing Family Household (ID & Invite Code Preserved)
insert into public.families (id, name, invite_code)
values ('3a131e95-0000-4000-8000-3a131e953a13', 'Family Household', 'HB-JBZKW5')
on conflict (id) do update set invite_code = 'HB-JBZKW5', name = 'Family Household';

-- Refresh PostgREST schema cache
notify pgrst, 'reload schema';
