-- Dogovor Online: optional cloud workspace, counterparty directory and document approval.
-- Run this file in Supabase SQL Editor after creating a fresh project.
create extension if not exists pgcrypto;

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
  token text not null unique default encode(gen_random_bytes(32),'hex'),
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
  content jsonb not null default '{}'::jsonb,
  status text not null default 'draft' check (status in ('draft','in_review','approved','archived')),
  version integer not null default 1,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table if not exists public.document_share_links (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.documents(id) on delete cascade,
  token text not null unique default encode(gen_random_bytes(32),'hex'),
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

create or replace function public.is_workspace_member(p_workspace_id uuid)
returns boolean language sql stable security definer set search_path=public
as $$ select exists(select 1 from public.workspace_members m where m.workspace_id=p_workspace_id and m.user_id=auth.uid()); $$;

create or replace function public.can_edit_workspace(p_workspace_id uuid)
returns boolean language sql stable security definer set search_path=public
as $$ select exists(select 1 from public.workspace_members m where m.workspace_id=p_workspace_id and m.user_id=auth.uid() and m.role in ('owner','admin','editor')); $$;

create or replace function public.create_my_workspace(p_name text default 'Мой кабинет')
returns uuid language plpgsql security definer set search_path=public
as $$
declare wid uuid;
begin
 if auth.uid() is null then raise exception 'Authentication required'; end if;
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
returns text language plpgsql security definer set search_path=public
as $$
declare v_token text;
begin
 if auth.uid() is null then raise exception 'Authentication required'; end if;
 if not exists(select 1 from public.documents d where d.id=p_document_id and public.can_edit_workspace(d.workspace_id)) then raise exception 'Not allowed'; end if;
 if p_mode not in ('fields','full') then raise exception 'Invalid mode'; end if;
 insert into public.document_share_links(document_id,mode,created_by)
 values(p_document_id,p_mode,auth.uid()) returning token into v_token;
 update public.documents set status='in_review',updated_at=now() where id=p_document_id;
 return v_token;
end;
$$;

create or replace function public.get_shared_document(p_token text)
returns jsonb language plpgsql security definer set search_path=public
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

create or replace function public.submit_shared_review(p_token text,p_content jsonb,p_decision text default 'changes_requested',p_comment text default '')
returns jsonb language plpgsql security definer set search_path=public
as $$
declare v_doc public.documents%rowtype; v_link public.document_share_links%rowtype; v_version integer;
begin
 if p_decision not in ('changes_requested','approved') then raise exception 'Invalid decision'; end if;
 select * into v_link from public.document_share_links where token=p_token and status='active' and expires_at>now() for update;
 if not found then raise exception 'Share link is invalid or expired'; end if;
 select * into v_doc from public.documents where id=v_link.document_id for update;
 if not exists(select 1 from public.document_locks where document_id=v_doc.id and share_token=p_token and expires_at>now()) then raise exception 'This document is currently being edited by another party or the edit session expired'; end if;
 if v_link.mode='fields' and jsonb_typeof(p_content) is distinct from 'object' then raise exception 'Invalid document content'; end if;
 v_version:=v_doc.version+1;
 update public.documents set content=p_content,version=v_version,status=case when p_decision='approved' then 'in_review' else 'in_review' end,updated_at=now() where id=v_doc.id;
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
create policy profiles_select_coworkers on public.profiles for select to authenticated using(exists(select 1 from public.workspace_members m where m.user_id=profiles.id and public.is_workspace_member(m.workspace_id)));
drop policy if exists profiles_update_self on public.profiles;
create policy profiles_update_self on public.profiles for update to authenticated using(id=auth.uid()) with check(id=auth.uid());

drop policy if exists workspaces_select_members on public.workspaces;
create policy workspaces_select_members on public.workspaces for select to authenticated using(public.is_workspace_member(id));
drop policy if exists workspaces_update_admin on public.workspaces;
create policy workspaces_update_admin on public.workspaces for update to authenticated using(public.can_edit_workspace(id)) with check(public.can_edit_workspace(id));

drop policy if exists members_select_workspace on public.workspace_members;
create policy members_select_workspace on public.workspace_members for select to authenticated using(public.is_workspace_member(workspace_id));
create or replace function public.can_admin_workspace(p_workspace_id uuid)
returns boolean language sql stable security definer set search_path=public
as $$ select exists(select 1 from public.workspace_members m where m.workspace_id=p_workspace_id and m.user_id=auth.uid() and m.role in ('owner','admin')); $$;
drop policy if exists members_manage_admin on public.workspace_members;
create policy members_manage_admin on public.workspace_members for all to authenticated
using(public.can_admin_workspace(workspace_id))
with check(public.can_admin_workspace(workspace_id));

drop policy if exists counterparties_read on public.counterparties;
create policy counterparties_read on public.counterparties for select to authenticated using(public.is_workspace_member(workspace_id));
drop policy if exists counterparties_write on public.counterparties;
create policy counterparties_write on public.counterparties for all to authenticated using(public.can_edit_workspace(workspace_id)) with check(public.can_edit_workspace(workspace_id) and created_by=auth.uid());

drop policy if exists documents_read on public.documents;
create policy documents_read on public.documents for select to authenticated using(public.is_workspace_member(workspace_id));
drop policy if exists documents_insert on public.documents;
create policy documents_insert on public.documents for insert to authenticated with check(public.can_edit_workspace(workspace_id) and created_by=auth.uid());
drop policy if exists documents_update on public.documents;
create policy documents_update on public.documents for update to authenticated using(public.can_edit_workspace(workspace_id)) with check(public.can_edit_workspace(workspace_id));
drop policy if exists documents_delete on public.documents;
create policy documents_delete on public.documents for delete to authenticated using(public.can_admin_workspace(documents.workspace_id));

drop policy if exists share_links_read on public.document_share_links;
create policy share_links_read on public.document_share_links for select to authenticated using(exists(select 1 from public.documents d where d.id=document_id and public.is_workspace_member(d.workspace_id)));
drop policy if exists share_links_manage on public.document_share_links;
create policy share_links_manage on public.document_share_links for all to authenticated using(exists(select 1 from public.documents d where d.id=document_id and public.can_edit_workspace(d.workspace_id))) with check(exists(select 1 from public.documents d where d.id=document_id and public.can_edit_workspace(d.workspace_id)) and created_by=auth.uid());

drop policy if exists reviews_read on public.document_reviews;
create policy reviews_read on public.document_reviews for select to authenticated using(exists(select 1 from public.documents d where d.id=document_id and public.is_workspace_member(d.workspace_id)));

grant execute on function public.create_my_workspace(text) to authenticated;
grant execute on function public.create_document_share(uuid,text) to authenticated;
grant execute on function public.get_shared_document(text) to anon,authenticated;
grant execute on function public.submit_shared_review(text,jsonb,text,text) to anon,authenticated;


-- Keep a minimal profile row for newly registered users and employee invitations.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path=public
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
for each row execute procedure public.handle_new_user();

alter table public.workspace_invitations enable row level security;
drop policy if exists invitations_manage_admin on public.workspace_invitations;
create policy invitations_manage_admin on public.workspace_invitations for all to authenticated
using(public.can_admin_workspace(workspace_invitations.workspace_id))
with check(exists(select 1 from public.workspace_members m where m.workspace_id=workspace_invitations.workspace_id and m.user_id=auth.uid() and m.role in ('owner','admin')) and invited_by=auth.uid());

create or replace function public.create_workspace_invite(p_workspace_id uuid,p_email text,p_role text default 'editor')
returns text language plpgsql security definer set search_path=public
as $$
declare v_token text;
begin
 if auth.uid() is null then raise exception 'Authentication required'; end if;
 if p_role not in ('admin','editor','viewer') then raise exception 'Invalid role'; end if;
 if not exists(select 1 from public.workspace_members m where m.workspace_id=p_workspace_id and m.user_id=auth.uid() and m.role in ('owner','admin')) then raise exception 'Not allowed'; end if;
 insert into public.workspace_invitations(workspace_id,email,role,invited_by)
 values(p_workspace_id,lower(trim(p_email)),p_role,auth.uid())
 returning token into v_token;
 return v_token;
end;
$$;

create or replace function public.accept_workspace_invite(p_token text)
returns uuid language plpgsql security definer set search_path=public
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
 on conflict(workspace_id,user_id) do update set role=excluded.role;
 update public.workspace_invitations set accepted_at=now() where id=v_inv.id;
 return v_inv.workspace_id;
end;
$$;

grant execute on function public.can_admin_workspace(uuid) to authenticated;
grant execute on function public.create_workspace_invite(uuid,text,text) to authenticated;
grant execute on function public.accept_workspace_invite(text) to authenticated;

grant usage on schema public to anon, authenticated;
grant select,insert,update,delete on public.profiles,public.workspaces,public.workspace_members,public.workspace_invitations,public.counterparties,public.documents,public.document_share_links,public.document_reviews to authenticated;

create or replace function public.acquire_shared_document_lock(p_token text)
returns boolean language plpgsql security definer set search_path=public
as $$
declare v_document uuid; v_existing public.document_locks%rowtype;
begin
 select document_id into v_document from public.document_share_links
 where token=p_token and status='active' and expires_at>now();
 if v_document is null then raise exception 'Share link is invalid or expired'; end if;
 select * into v_existing from public.document_locks where document_id=v_document for update;
 if found and v_existing.expires_at>now() and v_existing.share_token<>p_token then return false; end if;
 insert into public.document_locks(document_id,share_token,locked_by,locked_at,expires_at)
 values(v_document,p_token,'external',now(),now()+interval '20 minutes')
 on conflict(document_id) do update set share_token=excluded.share_token,locked_by='external',locked_at=now(),expires_at=now()+interval '20 minutes';
 return true;
end;
$$;

create or replace function public.release_shared_document_lock(p_token text)
returns boolean language plpgsql security definer set search_path=public
as $$
begin
 delete from public.document_locks where share_token=p_token;
 return found;
end;
$$;


grant execute on function public.acquire_shared_document_lock(text) to anon,authenticated;
grant execute on function public.release_shared_document_lock(text) to anon,authenticated;

revoke all on function public.handle_new_user() from public, anon, authenticated;
revoke all on function public.create_my_workspace(text) from public, anon;
revoke all on function public.create_document_share(uuid,text) from public, anon;
revoke all on function public.create_workspace_invite(uuid,text,text) from public, anon;
revoke all on function public.accept_workspace_invite(text) from public, anon;
revoke all on function public.is_workspace_member(uuid) from public, anon;
revoke all on function public.can_edit_workspace(uuid) from public, anon;
revoke all on function public.can_admin_workspace(uuid) from public, anon;
revoke all on public.workspace_invitations from authenticated;
grant select(id,workspace_id,email,role,expires_at,accepted_at,created_at) on public.workspace_invitations to authenticated;
grant insert(workspace_id,email,role,invited_by) on public.workspace_invitations to authenticated;
grant delete on public.workspace_invitations to authenticated;
