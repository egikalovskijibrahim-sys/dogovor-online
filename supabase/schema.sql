-- Dogovor Online: optional cloud workspace, counterparty directory and document approval.
-- Run this file in Supabase SQL Editor after creating a fresh project.
create extension if not exists pgcrypto with schema extensions;
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  email text unique,
  created_at timestamptz not null default now()
);

create table if not exists public.workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null default 'Мой кабинет',
  owner_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.workspace_members (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'editor' check (role in ('owner','admin','editor','viewer')),
  created_at timestamptz not null default now(),
  primary key(workspace_id,user_id),
  constraint workspace_members_profile_fkey foreign key(user_id) references public.profiles(id) on delete cascade
);

create table if not exists public.workspace_invitations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  email text not null,
  role text not null check (role in ('admin','editor','viewer')),
  token text not null unique default encode(extensions.gen_random_bytes(32),'hex'),
  invited_by uuid not null references auth.users(id),
  accepted_at timestamptz,
  expires_at timestamptz not null default (now() + interval '7 days'),
  created_at timestamptz not null default now()
);

create table if not exists public.counterparties (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  created_by uuid not null references auth.users(id),
  name text not null,
  inn text,
  details jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  constraint counterparties_workspace_name_unique unique(workspace_id,name)
);

create table if not exists public.documents (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  created_by uuid not null references auth.users(id),
  template_slug text not null,
  title text not null,
  content jsonb not null default '{}'::jsonb check(jsonb_typeof(content)='object'),
  editor_state jsonb,
  client_id text,
  client_updated_at timestamptz,
  local_status text not null default 'draft' check(local_status in ('draft','ready')),
  unique(workspace_id,client_id),
  status text not null default 'draft' check (status in ('draft','in_review','approved','archived')),
  version integer not null default 1,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

-- Also upgrade the initial cloud schema, if already installed.
alter table public.documents add column if not exists editor_state jsonb;
alter table public.documents add column if not exists client_id text;
alter table public.documents add column if not exists client_updated_at timestamptz;
alter table public.documents add column if not exists local_status text not null default 'draft' check(local_status in ('draft','ready'));
create unique index if not exists documents_client_id_idx on public.documents(workspace_id,client_id);

create table if not exists public.document_share_links (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.documents(id) on delete cascade,
  token text not null unique default encode(extensions.gen_random_bytes(32),'hex'),
  mode text not null default 'fields' check (mode in ('fields','full')),
  status text not null default 'active' check (status in ('active','completed','revoked')),
  created_by uuid not null references auth.users(id),
  expires_at timestamptz not null default (now() + interval '14 days'),
  created_at timestamptz not null default now()
);

create table if not exists public.document_locks (
  document_id uuid primary key references public.documents(id) on delete cascade,
  share_token text not null,
  locked_by text not null default 'external',
  locked_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '20 minutes')
);

create table if not exists public.document_reviews (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.documents(id) on delete cascade,
  version integer not null,
  reviewer_id uuid references auth.users(id) on delete set null,
  reviewer_label text not null default 'Контрагент',
  decision text not null check (decision in ('changes_requested','approved')),
  comment text not null default '',
  content_snapshot jsonb not null,
  created_at timestamptz not null default now()
);

create or replace function private.is_workspace_member(p_workspace_id uuid)
returns boolean language sql stable security definer set search_path=''
as $$ select exists(select 1 from public.workspace_members m where m.workspace_id=p_workspace_id and m.user_id=auth.uid()); $$;

create or replace function private.can_edit_workspace(p_workspace_id uuid)
returns boolean language sql stable security definer set search_path=''
as $$ select exists(select 1 from public.workspace_members m where m.workspace_id=p_workspace_id and m.user_id=auth.uid() and m.role in ('owner','admin','editor')); $$;

create or replace function private.can_admin_workspace(p_workspace_id uuid)
returns boolean language sql stable security definer set search_path=''
as $$ select exists(select 1 from public.workspace_members m where m.workspace_id=p_workspace_id and m.user_id=auth.uid() and m.role in ('owner','admin')); $$;

create or replace function public.create_my_workspace(p_name text default 'Мой кабинет')
returns uuid language plpgsql security definer set search_path=''
as $$
declare wid uuid;
begin
 if auth.uid() is null then raise exception 'Authentication required'; end if;
 perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text,0));
 insert into public.profiles(id,email) values(auth.uid(),auth.jwt()->>'email') on conflict(id) do update set email=excluded.email;
 select id into wid from public.workspaces where owner_id=auth.uid() order by created_at limit 1;
 if wid is null then
  insert into public.workspaces(name,owner_id) values(coalesce(nullif(trim(p_name),''),'Мой кабинет'),auth.uid()) returning id into wid;
  insert into public.workspace_members(workspace_id,user_id,role) values(wid,auth.uid(),'owner');
 end if;
 return wid;
end;
$$;

create or replace function public.create_document_share(p_document_id uuid,p_mode text default 'fields')
returns text language plpgsql security definer set search_path=''
as $$
declare v_token text;
begin
 if auth.uid() is null then raise exception 'Authentication required'; end if;
 if not exists(select 1 from public.documents d where d.id=p_document_id and private.can_edit_workspace(d.workspace_id)) then raise exception 'Not allowed'; end if;
 if p_mode not in ('fields','full') then raise exception 'Invalid mode'; end if;
 insert into public.document_share_links(document_id,mode,created_by)
 values(p_document_id,p_mode,auth.uid()) returning token into v_token;
 update public.documents set status='in_review',updated_at=now() where id=p_document_id;
 return v_token;
end;
$$;

create or replace function public.get_shared_document(p_token text)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare result jsonb;
begin
 select jsonb_build_object(
  'id',d.id,'title',d.title,'template_slug',d.template_slug,'content',d.content,
  'status',d.status,'version',d.version,'mode',l.mode,'expires_at',l.expires_at
 ) into result
 from public.document_share_links l join public.documents d on d.id=l.document_id
 where l.token=p_token and l.status='active' and l.expires_at>now();
 if result is null then raise exception 'Share link is invalid or expired'; end if;
 return result;
end;
$$;

create or replace function public.submit_shared_review(p_token text,p_content jsonb,p_decision text default 'changes_requested',p_comment text default '',p_expected_version integer default null)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare v_doc public.documents%rowtype; v_link public.document_share_links%rowtype; v_version integer;
begin
 if p_decision not in ('changes_requested','approved') then raise exception 'Invalid decision'; end if;
 if jsonb_typeof(p_content) is distinct from 'object' or octet_length(p_content::text)>2000000 then raise exception 'Invalid document content'; end if;
 select * into v_link from public.document_share_links where token=p_token and status='active' and expires_at>now() for update;
 if not found then raise exception 'Share link is invalid or expired'; end if;
 select * into v_doc from public.documents where id=v_link.document_id for update;
 if not exists(select 1 from public.document_locks where document_id=v_doc.id and share_token=p_token and expires_at>now()) then raise exception 'This document is currently being edited by another party or the edit session expired'; end if;
 if p_expected_version is null or p_expected_version<>v_doc.version then raise exception 'Document changed; reload the link'; end if;
 if v_link.mode='fields' and p_content is distinct from v_doc.content then raise exception 'This link is read-only'; end if;
 if v_link.mode='full' and p_content is distinct from v_doc.content then
  if (p_content - 'sections') is distinct from (v_doc.content - 'sections')
     or jsonb_typeof(p_content->'sections') is distinct from 'array'
     or jsonb_typeof(v_doc.content->'sections') is distinct from 'array' then
   raise exception 'Only section text may be changed';
  end if;
  if jsonb_array_length(p_content->'sections')<>jsonb_array_length(v_doc.content->'sections') or exists (
    select 1 from jsonb_array_elements(p_content->'sections') with ordinality as a(value,n)
    join jsonb_array_elements(v_doc.content->'sections') with ordinality as b(value,n) using(n)
    where (a.value - 'text') is distinct from (b.value - 'text') or jsonb_typeof(a.value->'text') is distinct from 'string'
  ) then raise exception 'Only section text may be changed'; end if;
 end if;

 v_version:=v_doc.version+1;
 update public.documents set content=p_content,editor_state=case when p_content is distinct from v_doc.content then null else editor_state end,version=v_version,status=case when p_decision='approved' then 'approved' else 'in_review' end,updated_at=now() where id=v_doc.id;
 update public.document_share_links set status='completed' where id=v_link.id;
 insert into public.document_reviews(document_id,version,reviewer_label,decision,comment,content_snapshot)
 values(v_doc.id,v_version,'Контрагент',p_decision,left(coalesce(p_comment,''),4000),p_content);
 delete from public.document_locks where document_id=v_doc.id and share_token=p_token;
 return jsonb_build_object('document_id',v_doc.id,'version',v_version,'decision',p_decision);
end;
$$;

alter table public.profiles enable row level security;
alter table public.workspaces enable row level security;
alter table public.workspace_members enable row level security;
alter table public.counterparties enable row level security;
alter table public.documents enable row level security;
alter table public.document_share_links enable row level security;
alter table public.document_reviews enable row level security;
alter table public.document_locks enable row level security;

drop policy if exists profiles_select_self on public.profiles;
create policy profiles_select_self on public.profiles for select to authenticated using(id=auth.uid());
drop policy if exists profiles_select_coworkers on public.profiles;
create policy profiles_select_coworkers on public.profiles for select to authenticated using(exists(select 1 from public.workspace_members m where m.user_id=profiles.id and private.is_workspace_member(m.workspace_id)));
drop policy if exists profiles_update_self on public.profiles;
create policy profiles_update_self on public.profiles for update to authenticated using(id=auth.uid()) with check(id=auth.uid());

drop policy if exists workspaces_select_members on public.workspaces;
create policy workspaces_select_members on public.workspaces for select to authenticated using(private.is_workspace_member(id));
drop policy if exists workspaces_update_admin on public.workspaces;
create policy workspaces_update_admin on public.workspaces for update to authenticated using(private.can_admin_workspace(id)) with check(private.can_admin_workspace(id));

drop policy if exists members_select_workspace on public.workspace_members;
create policy members_select_workspace on public.workspace_members for select to authenticated using(private.is_workspace_member(workspace_id));
drop policy if exists members_manage_admin on public.workspace_members;
create policy members_manage_admin on public.workspace_members for all to authenticated
using(private.can_admin_workspace(workspace_id))
with check(private.can_admin_workspace(workspace_id));

drop policy if exists counterparties_read on public.counterparties;
create policy counterparties_read on public.counterparties for select to authenticated using(private.is_workspace_member(workspace_id));
drop policy if exists counterparties_write on public.counterparties;
create policy counterparties_write on public.counterparties for all to authenticated using(private.can_edit_workspace(workspace_id)) with check(private.can_edit_workspace(workspace_id) and created_by=auth.uid());

drop policy if exists documents_read on public.documents;
create policy documents_read on public.documents for select to authenticated using(private.is_workspace_member(workspace_id));
drop policy if exists documents_insert on public.documents;
create policy documents_insert on public.documents for insert to authenticated with check(private.can_edit_workspace(workspace_id) and created_by=auth.uid());
drop policy if exists documents_update on public.documents;
create policy documents_update on public.documents for update to authenticated using(private.can_edit_workspace(workspace_id)) with check(private.can_edit_workspace(workspace_id));
drop policy if exists documents_delete on public.documents;
create policy documents_delete on public.documents for delete to authenticated using(private.can_admin_workspace(documents.workspace_id));

drop policy if exists share_links_read on public.document_share_links;
create policy share_links_read on public.document_share_links for select to authenticated using(exists(select 1 from public.documents d where d.id=document_id and private.is_workspace_member(d.workspace_id)));
drop policy if exists share_links_manage on public.document_share_links;
create policy share_links_manage on public.document_share_links for all to authenticated using(exists(select 1 from public.documents d where d.id=document_id and private.can_edit_workspace(d.workspace_id))) with check(exists(select 1 from public.documents d where d.id=document_id and private.can_edit_workspace(d.workspace_id)) and created_by=auth.uid());

drop policy if exists reviews_read on public.document_reviews;
create policy reviews_read on public.document_reviews for select to authenticated using(exists(select 1 from public.documents d where d.id=document_id and private.is_workspace_member(d.workspace_id)));

grant execute on function public.create_my_workspace(text) to authenticated;
grant execute on function public.create_document_share(uuid,text) to authenticated;
grant execute on function public.get_shared_document(text) to anon,authenticated;
grant execute on function public.submit_shared_review(text,jsonb,text,text,integer) to anon,authenticated;


-- Keep a minimal profile row for newly registered users and employee invitations.
create or replace function private.handle_new_user()
returns trigger language plpgsql security definer set search_path=''
as $$
begin
 insert into public.profiles(id,full_name,email)
 values(new.id,coalesce(new.raw_user_meta_data->>'full_name',''),new.email)
 on conflict(id) do update set email=excluded.email;
 return new;
end;
$$;
drop trigger if exists on_auth_user_created_profile on auth.users;
create trigger on_auth_user_created_profile after insert on auth.users
for each row execute procedure private.handle_new_user();

alter table public.workspace_invitations enable row level security;
drop policy if exists invitations_manage_admin on public.workspace_invitations;
create policy invitations_manage_admin on public.workspace_invitations for all to authenticated
using(private.can_admin_workspace(workspace_invitations.workspace_id))
with check(exists(select 1 from public.workspace_members m where m.workspace_id=workspace_invitations.workspace_id and m.user_id=auth.uid() and m.role in ('owner','admin')) and invited_by=auth.uid());

create or replace function public.create_workspace_invite(p_workspace_id uuid,p_email text,p_role text default 'editor')
returns text language plpgsql security definer set search_path=''
as $$
declare v_token text;
begin
 if auth.uid() is null then raise exception 'Authentication required'; end if;
 if p_role not in ('admin','editor','viewer') then raise exception 'Invalid role'; end if;
 if p_email is null or p_email !~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$' then raise exception 'Invalid email'; end if;
 if not exists(select 1 from public.workspace_members m where m.workspace_id=p_workspace_id and m.user_id=auth.uid() and m.role in ('owner','admin')) then raise exception 'Not allowed'; end if;
 insert into public.workspace_invitations(workspace_id,email,role,invited_by)
 values(p_workspace_id,lower(trim(p_email)),p_role,auth.uid())
 returning token into v_token;
 return v_token;
end;
$$;

create or replace function public.accept_workspace_invite(p_token text)
returns uuid language plpgsql security definer set search_path=''
as $$
declare v_inv public.workspace_invitations%rowtype;
begin
 if auth.uid() is null then raise exception 'Authentication required'; end if;
 select * into v_inv from public.workspace_invitations
 where token=p_token and accepted_at is null and expires_at>now()
 for update;
 if not found then raise exception 'Invitation is invalid or expired'; end if;
 if lower(v_inv.email)<>lower(coalesce(auth.jwt()->>'email','')) then raise exception 'This invitation belongs to another email address'; end if;
 insert into public.profiles(id,email) values(auth.uid(),auth.jwt()->>'email') on conflict(id) do update set email=excluded.email;
 insert into public.workspace_members(workspace_id,user_id,role)
 values(v_inv.workspace_id,auth.uid(),v_inv.role)
 on conflict(workspace_id,user_id) do nothing;
 update public.workspace_invitations set accepted_at=now() where id=v_inv.id;
 return v_inv.workspace_id;
end;
$$;

grant execute on function private.can_admin_workspace(uuid) to authenticated;
grant execute on function public.create_workspace_invite(uuid,text,text) to authenticated;
grant execute on function public.accept_workspace_invite(text) to authenticated;

grant usage on schema public to anon, authenticated;
grant select,insert,update,delete on public.profiles,public.workspaces,public.workspace_members,public.workspace_invitations,public.counterparties,public.documents,public.document_share_links,public.document_reviews to authenticated;

create or replace function public.acquire_shared_document_lock(p_token text)
returns boolean language plpgsql security definer set search_path=''
as $$
declare v_document uuid; v_existing public.document_locks%rowtype;
begin
 select document_id into v_document from public.document_share_links
 where token=p_token and status='active' and expires_at>now();
 if v_document is null then raise exception 'Share link is invalid or expired'; end if;
 perform 1 from public.documents where id=v_document for update;
 select * into v_existing from public.document_locks where document_id=v_document for update;
 if found and v_existing.expires_at>now() and v_existing.share_token<>p_token then return false; end if;
 insert into public.document_locks(document_id,share_token,locked_by,locked_at,expires_at)
 values(v_document,p_token,'external',now(),now()+interval '20 minutes')
 on conflict(document_id) do update set share_token=excluded.share_token,locked_by='external',locked_at=now(),expires_at=now()+interval '20 minutes';
 return true;
end;
$$;

create or replace function public.release_shared_document_lock(p_token text)
returns boolean language plpgsql security definer set search_path=''
as $$
begin
 delete from public.document_locks where share_token=p_token;
 return found;
end;
$$;


grant execute on function public.acquire_shared_document_lock(text) to anon,authenticated;
grant execute on function public.release_shared_document_lock(text) to anon,authenticated;

revoke all on function private.handle_new_user() from public, anon, authenticated;
revoke all on function public.create_my_workspace(text) from public, anon;
revoke all on function public.create_document_share(uuid,text) from public, anon;
revoke all on function public.create_workspace_invite(uuid,text,text) from public, anon;
revoke all on function public.accept_workspace_invite(text) from public, anon;
revoke all on function private.is_workspace_member(uuid) from public, anon;
revoke all on function private.can_edit_workspace(uuid) from public, anon;
revoke all on function private.can_admin_workspace(uuid) from public, anon;
revoke all on public.workspace_invitations from authenticated;
grant select(id,workspace_id,email,role,expires_at,accepted_at,created_at) on public.workspace_invitations to authenticated;
grant insert(workspace_id,email,role,invited_by) on public.workspace_invitations to authenticated;
grant delete on public.workspace_invitations to authenticated;

-- Restrict exposed API grants independently of row policies. Only the functions
-- below can create workspaces/invitations or register membership.
revoke all on public.profiles,public.workspaces,public.workspace_members,public.workspace_invitations,
 public.counterparties,public.documents,public.document_share_links,public.document_reviews,public.document_locks
 from public,anon,authenticated;
grant select on public.profiles,public.workspaces,public.workspace_members,public.counterparties,
 public.documents,public.document_reviews to authenticated;
grant update(full_name) on public.profiles to authenticated;
grant update(name) on public.workspaces to authenticated;
grant select(id,workspace_id,email,role,expires_at,accepted_at,created_at) on public.workspace_invitations to authenticated;
grant select(id,document_id,mode,status,created_by,expires_at,created_at) on public.document_share_links to authenticated;
grant insert(workspace_id,created_by,name,inn,details,updated_at) on public.counterparties to authenticated;
grant update(workspace_id,created_by,name,inn,details,updated_at) on public.counterparties to authenticated;
grant delete on public.counterparties to authenticated;
grant insert(workspace_id,created_by,template_slug,title,content,editor_state,client_id,client_updated_at,local_status) on public.documents to authenticated;
grant update(title,content,editor_state,client_updated_at,local_status) on public.documents to authenticated;
grant delete on public.documents to authenticated;

revoke all on function private.is_workspace_member(uuid),private.can_edit_workspace(uuid),private.can_admin_workspace(uuid) from public,anon;
grant execute on function private.is_workspace_member(uuid),private.can_edit_workspace(uuid),private.can_admin_workspace(uuid) to authenticated;
revoke all on function private.handle_new_user() from public,anon,authenticated;
revoke all on function public.create_my_workspace(text),public.create_document_share(uuid,text),
 public.create_workspace_invite(uuid,text,text),public.accept_workspace_invite(text) from public,anon;
grant execute on function public.create_my_workspace(text),public.create_document_share(uuid,text),
 public.create_workspace_invite(uuid,text,text),public.accept_workspace_invite(text) to authenticated;
revoke all on function public.get_shared_document(text),public.submit_shared_review(text,jsonb,text,text,integer),
 public.acquire_shared_document_lock(text),public.release_shared_document_lock(text) from public;
grant execute on function public.get_shared_document(text),public.submit_shared_review(text,jsonb,text,text,integer),
 public.acquire_shared_document_lock(text),public.release_shared_document_lock(text) to anon,authenticated;

-- Prevent direct API clients from transferring record ownership and prevent a
-- stale local upload from overwriting a document under external review.
create or replace function private.guard_document_write() returns trigger
 language plpgsql security definer set search_path='' as $$
begin
 if new.workspace_id<>old.workspace_id or new.created_by<>old.created_by or new.client_id is distinct from old.client_id then
  raise exception 'Document ownership cannot be changed';
 end if;
 -- Review RPCs update the version/status themselves. Ordinary REST writes
 -- cannot set these columns, so their updates increment the version here.
 if new.version=old.version and new.content is distinct from old.content then
  if exists(select 1 from public.document_locks where document_id=old.id and expires_at>now()) then
   raise exception 'Document is being reviewed';
  end if;
  if old.status in ('in_review','approved') then raise exception 'Create a new draft rather than overwriting a reviewed document'; end if;
  new.version:=old.version+1;
 end if;
 new.updated_at:=now();
 return new;
end; $$;
revoke all on function private.guard_document_write() from public,anon,authenticated;
drop trigger if exists guard_document_write on public.documents;
create trigger guard_document_write before update on public.documents
 for each row execute function private.guard_document_write();

create or replace function private.guard_counterparty_write() returns trigger
 language plpgsql set search_path='' as $$
begin
 if new.workspace_id<>old.workspace_id then raise exception 'Counterparty ownership cannot be changed'; end if;
 new.created_by:=old.created_by;
 new.updated_at:=now();
 return new;
end; $$;
revoke all on function private.guard_counterparty_write() from public,anon,authenticated;
drop trigger if exists guard_counterparty_write on public.counterparties;
create trigger guard_counterparty_write before update on public.counterparties
 for each row execute function private.guard_counterparty_write();
drop policy if exists counterparties_write on public.counterparties;
drop policy if exists counterparties_insert on public.counterparties;
create policy counterparties_insert on public.counterparties for insert to authenticated
 with check(private.can_edit_workspace(workspace_id) and created_by=auth.uid());
drop policy if exists counterparties_update on public.counterparties;
create policy counterparties_update on public.counterparties for update to authenticated
 using(private.can_edit_workspace(workspace_id)) with check(private.can_edit_workspace(workspace_id));
drop policy if exists counterparties_delete on public.counterparties;
create policy counterparties_delete on public.counterparties for delete to authenticated
 using(private.can_edit_workspace(workspace_id));

create index if not exists members_user_idx on public.workspace_members(user_id);
create index if not exists documents_workspace_idx on public.documents(workspace_id,updated_at desc);
create index if not exists invitations_workspace_idx on public.workspace_invitations(workspace_id);
create index if not exists review_document_idx on public.document_reviews(document_id,created_at desc);
create index if not exists share_document_idx on public.document_share_links(document_id);

-- Remove the earlier public helper functions and legacy review endpoint.
drop function if exists public.submit_shared_review(text,jsonb,text,text);
drop function if exists public.handle_new_user();
drop function if exists public.is_workspace_member(uuid);
drop function if exists public.can_edit_workspace(uuid);
drop function if exists public.can_admin_workspace(uuid);

-- Cloud account hardening: validate actual confirmed email and current inviter rights.
create or replace function public.accept_workspace_invite(p_token text)
returns uuid language plpgsql security definer set search_path=''
as $$
declare v_inv public.workspace_invitations%rowtype; v_email text;
begin
 if auth.uid() is null then raise exception 'Authentication required'; end if;
 select email into v_email from auth.users
 where id=auth.uid() and email_confirmed_at is not null;
 if v_email is null then raise exception 'Confirm your email before accepting an invitation'; end if;
 select * into v_inv from public.workspace_invitations
 where token=p_token and accepted_at is null and expires_at>now()
 for update;
 if not found then raise exception 'Invitation is invalid or expired'; end if;
 if lower(v_inv.email)<>lower(v_email) then raise exception 'This invitation belongs to another email address'; end if;
 if not exists(select 1 from public.workspace_members m where m.workspace_id=v_inv.workspace_id and m.user_id=v_inv.invited_by and m.role in ('owner','admin')) then
  raise exception 'This invitation is no longer authorized';
 end if;
 insert into public.profiles(id,email) values(auth.uid(),v_email) on conflict(id) do update set email=excluded.email;
 insert into public.workspace_members(workspace_id,user_id,role)
 values(v_inv.workspace_id,auth.uid(),v_inv.role)
 on conflict(workspace_id,user_id) do nothing;
 update public.workspace_invitations set accepted_at=now() where id=v_inv.id;
 return v_inv.workspace_id;
end;
$$;
revoke all on function public.accept_workspace_invite(text) from public,anon;
grant execute on function public.accept_workspace_invite(text) to authenticated;

-- Membership and sharing mutations are only available through checked RPCs.
drop policy if exists members_manage_admin on public.workspace_members;
drop policy if exists share_links_manage on public.document_share_links;
drop policy if exists invitations_manage_admin on public.workspace_invitations;
drop policy if exists invitations_read_admin on public.workspace_invitations;
create policy invitations_read_admin on public.workspace_invitations for select to authenticated
 using(private.can_admin_workspace(workspace_id));

-- Combine read policies and cache per-statement identity lookups.
drop policy if exists profiles_select_self on public.profiles;
drop policy if exists profiles_select_coworkers on public.profiles;
drop policy if exists profiles_select_workspace on public.profiles;
create policy profiles_select_workspace on public.profiles for select to authenticated
 using(id=(select auth.uid()) or exists(select 1 from public.workspace_members m where m.user_id=profiles.id and private.is_workspace_member(m.workspace_id)));
alter policy profiles_update_self on public.profiles using(id=(select auth.uid())) with check(id=(select auth.uid()));
alter policy documents_insert on public.documents with check(private.can_edit_workspace(workspace_id) and created_by=(select auth.uid()));
alter policy counterparties_insert on public.counterparties with check(private.can_edit_workspace(workspace_id) and created_by=(select auth.uid()));

-- Index foreign keys for growing customer workspaces.
create index if not exists counterparties_created_by_idx on public.counterparties(created_by);
create index if not exists document_reviews_reviewer_idx on public.document_reviews(reviewer_id);
create index if not exists document_share_links_created_by_idx on public.document_share_links(created_by);
create index if not exists documents_created_by_idx on public.documents(created_by);
create index if not exists workspace_invitations_invited_by_idx on public.workspace_invitations(invited_by);
create index if not exists workspaces_owner_idx on public.workspaces(owner_id);
-- Safe, additive update for an existing Dogovor Online database.
-- Owner can manage all non-owner roles; admin can manage editors/viewers only.
alter table public.workspace_invitations add column if not exists revoked_at timestamptz;
grant select(revoked_at) on public.workspace_invitations to authenticated;

create or replace function private.manage_workspace_member(p_workspace_id uuid,p_user_id uuid,p_role text)
returns void language plpgsql security definer set search_path=''
as $$
declare actor text; target text;
begin
 if auth.uid() is null or p_user_id is null or p_user_id=auth.uid() then raise exception 'Not allowed'; end if;
 if p_role is not null and p_role not in ('admin','editor','viewer') then raise exception 'Invalid role'; end if;
 perform 1 from public.workspaces where id=p_workspace_id for update;
 select role into actor from public.workspace_members where workspace_id=p_workspace_id and user_id=auth.uid();
 select role into target from public.workspace_members where workspace_id=p_workspace_id and user_id=p_user_id;
 if actor is null or target is null or target='owner' or
 not (actor='owner' or (actor='admin' and target in ('editor','viewer') and (p_role is null or p_role in ('editor','viewer')))) then raise exception 'Not allowed'; end if;
 if p_role is null then
  delete from public.workspace_members where workspace_id=p_workspace_id and user_id=p_user_id;
  update public.workspace_invitations set revoked_at=now() where workspace_id=p_workspace_id and accepted_at is null and revoked_at is null and
   (invited_by=p_user_id or lower(email)=(select lower(email) from auth.users where id=p_user_id));
 else
  update public.workspace_members set role=p_role where workspace_id=p_workspace_id and user_id=p_user_id;
  if target='admin' and p_role<>'admin' then
   update public.workspace_invitations set revoked_at=now() where workspace_id=p_workspace_id and invited_by=p_user_id and accepted_at is null and revoked_at is null;
  end if;
 end if;
end;
$$;
create or replace function public.manage_workspace_member(p_workspace_id uuid,p_user_id uuid,p_role text)
returns void language sql security invoker set search_path=''
as $$ select private.manage_workspace_member(p_workspace_id,p_user_id,p_role); $$;

create or replace function private.revoke_workspace_invite(p_workspace_id uuid,p_invite_id uuid)
returns void language plpgsql security definer set search_path=''
as $$
declare actor text;
begin
 if auth.uid() is null then raise exception 'Not allowed'; end if;
 perform 1 from public.workspaces where id=p_workspace_id for update;
 select role into actor from public.workspace_members where workspace_id=p_workspace_id and user_id=auth.uid();
 if actor is null or actor not in ('owner','admin') then raise exception 'Not allowed'; end if;
 update public.workspace_invitations set revoked_at=now() where id=p_invite_id and workspace_id=p_workspace_id
 and accepted_at is null and revoked_at is null and (actor='owner' or role in ('editor','viewer'));
 if not found then raise exception 'Not allowed or invitation already used'; end if;
end;
$$;
create or replace function public.revoke_workspace_invite(p_workspace_id uuid,p_invite_id uuid)
returns void language sql security invoker set search_path=''
as $$ select private.revoke_workspace_invite(p_workspace_id,p_invite_id); $$;

create or replace function public.create_workspace_invite(p_workspace_id uuid,p_email text,p_role text default 'editor')
returns text language plpgsql security definer set search_path=''
as $$
declare v_token text; actor text;
begin
 if auth.uid() is null then raise exception 'Authentication required'; end if;
 if p_role is null or p_role not in ('admin','editor','viewer') then raise exception 'Invalid role'; end if;
 if p_email is null or length(p_email)>254 or trim(p_email) !~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$' then raise exception 'Invalid email'; end if;
 perform 1 from public.workspaces where id=p_workspace_id for update;
 select role into actor from public.workspace_members where workspace_id=p_workspace_id and user_id=auth.uid();
 if actor is null or not (actor='owner' or (actor='admin' and p_role in ('editor','viewer'))) then raise exception 'Not allowed'; end if;
 if exists(select 1 from public.workspace_members m join auth.users u on u.id=m.user_id where m.workspace_id=p_workspace_id and lower(u.email)=lower(trim(p_email))) then raise exception 'Already a member'; end if;
 if exists(select 1 from public.workspace_invitations i where i.workspace_id=p_workspace_id and lower(i.email)=lower(trim(p_email)) and i.accepted_at is null and i.revoked_at is null and i.expires_at>now() and (actor='admin' and i.role='admin')) then raise exception 'Not allowed'; end if;
 update public.workspace_invitations set revoked_at=now() where workspace_id=p_workspace_id and email=lower(trim(p_email)) and accepted_at is null and revoked_at is null and expires_at>now();
 insert into public.workspace_invitations(workspace_id,email,role,invited_by)
 values(p_workspace_id,lower(trim(p_email)),p_role,auth.uid()) returning token into v_token;
 return v_token;
end;
$$;

create or replace function public.accept_workspace_invite(p_token text)
returns uuid language plpgsql security definer set search_path=''
as $$
declare v_inv public.workspace_invitations%rowtype; v_email text; wid uuid; actor text;
begin
 if auth.uid() is null then raise exception 'Authentication required'; end if;
 select email into v_email from auth.users where id=auth.uid() and email_confirmed_at is not null;
 if v_email is null then raise exception 'Confirm your email before accepting an invitation'; end if;
 select workspace_id into wid from public.workspace_invitations where token=p_token;
 if wid is null then raise exception 'Invitation is invalid or expired'; end if;
 perform 1 from public.workspaces where id=wid for update;
 select * into v_inv from public.workspace_invitations where token=p_token and accepted_at is null and revoked_at is null and expires_at>now() for update;
 if not found then raise exception 'Invitation is invalid or expired'; end if;
 if lower(v_inv.email)<>lower(v_email) then raise exception 'This invitation belongs to another email address'; end if;
 select role into actor from public.workspace_members where workspace_id=v_inv.workspace_id and user_id=v_inv.invited_by;
 if actor is null or not (actor='owner' or (actor='admin' and v_inv.role in ('editor','viewer'))) then raise exception 'This invitation is no longer authorized'; end if;
 insert into public.profiles(id,email) values(auth.uid(),v_email) on conflict(id) do update set email=excluded.email;
 insert into public.workspace_members(workspace_id,user_id,role) values(v_inv.workspace_id,auth.uid(),v_inv.role) on conflict(workspace_id,user_id) do nothing;
 update public.workspace_invitations set accepted_at=now() where id=v_inv.id;
 return v_inv.workspace_id;
end;
$$;
revoke all on function private.manage_workspace_member(uuid,uuid,text),private.revoke_workspace_invite(uuid,uuid),public.manage_workspace_member(uuid,uuid,text),public.revoke_workspace_invite(uuid,uuid),public.create_workspace_invite(uuid,text,text),public.accept_workspace_invite(text) from public,anon;
grant execute on function private.manage_workspace_member(uuid,uuid,text),private.revoke_workspace_invite(uuid,uuid),public.manage_workspace_member(uuid,uuid,text),public.revoke_workspace_invite(uuid,uuid),public.create_workspace_invite(uuid,text,text),public.accept_workspace_invite(text) to authenticated;
-- Rate-limit calls to the external registry; no client access to counters.
create table if not exists private.inn_lookup_quota (
 user_id uuid not null, day date not null, hits integer not null default 0,
 primary key(user_id,day)
);
alter table private.inn_lookup_quota enable row level security;
revoke all on private.inn_lookup_quota from public,anon,authenticated;
create or replace function public.consume_inn_lookup_quota(p_user uuid)
returns boolean language plpgsql security definer set search_path=''
as $$
declare n integer; d date:=(now() at time zone 'UTC')::date;
begin
 if p_user is null then return false; end if;
 -- Serialize daily counters and cap the overall provider usage.
 perform pg_advisory_xact_lock(14129, (d-date '2000-01-01')::integer);
 delete from private.inn_lookup_quota where day<d-2;
 if (select coalesce(sum(hits),0) from private.inn_lookup_quota where day=d)>=1000 then return false; end if;
 insert into private.inn_lookup_quota(user_id,day,hits) values(p_user,d,1)
 on conflict(user_id,day) do update set hits=private.inn_lookup_quota.hits+1
 where private.inn_lookup_quota.hits<30 returning hits into n;
 return n is not null;
end;
$$;
revoke all on function public.consume_inn_lookup_quota(uuid) from public,anon,authenticated;
grant execute on function public.consume_inn_lookup_quota(uuid) to service_role;
