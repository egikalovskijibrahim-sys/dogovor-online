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
