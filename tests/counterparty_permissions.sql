-- Transactional integration test of actual workspace counterparties. No fixture data remains.
begin;
do $$
declare o uuid:=gen_random_uuid(); e uuid:=gen_random_uuid(); v uuid:=gen_random_uuid(); x uuid:=gen_random_uuid();
 w uuid; c uuid; invite text; denied boolean;
begin
 begin
  insert into auth.users(id,email,email_confirmed_at,aud,role)
  select id,'qa-contact-'||id||'@example.invalid',now(),'authenticated','authenticated'
  from unnest(array[o,e,v,x]) id;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub',o::text,true);
  w:=public.create_my_workspace('QA contact permissions');
  insert into public.counterparties(workspace_id,created_by,name,details)
  values(w,o,'Synthetic QA card','{"party":"Synthetic QA card"}') returning id into c;
  invite:=public.create_workspace_invite(w,'qa-contact-'||e||'@example.invalid','editor');
  perform set_config('request.jwt.claim.sub',e::text,true);
  perform public.accept_workspace_invite(invite);
  if not exists(select 1 from public.counterparties where id=c) then raise exception 'Editor cannot read card'; end if;
  update public.counterparties set name='Synthetic QA updated' where id=c;
  if not found then raise exception 'Editor cannot update card'; end if;
  perform set_config('request.jwt.claim.sub',o::text,true);
  invite:=public.create_workspace_invite(w,'qa-contact-'||v||'@example.invalid','viewer');
  perform set_config('request.jwt.claim.sub',v::text,true);
  perform public.accept_workspace_invite(invite);
  if not exists(select 1 from public.counterparties where id=c) then raise exception 'Viewer cannot read card'; end if;
  update public.counterparties set name='Denied' where id=c;
  if found then raise exception 'Viewer could update card'; end if;
  delete from public.counterparties where id=c;
  if found then raise exception 'Viewer could delete card'; end if;
  denied:=false;
  begin insert into public.counterparties(workspace_id,created_by,name) values(w,v,'Denied'); exception when insufficient_privilege then denied:=true; end;
  if not denied then raise exception 'Viewer could insert card'; end if;
  perform set_config('request.jwt.claim.sub',x::text,true);
  if exists(select 1 from public.counterparties where id=c) then raise exception 'Unrelated account read card'; end if;
  update public.counterparties set name='Denied' where id=c;
  if found then raise exception 'Unrelated account updated card'; end if;
  perform set_config('request.jwt.claim.sub',o::text,true);
  if not exists(select 1 from public.counterparties where id=c and name='Synthetic QA updated' and created_by=o) then raise exception 'Owner card changed unexpectedly'; end if;
  raise exception using errcode='PZ001',message='rollback synthetic fixtures';
 exception when sqlstate 'PZ001' then
  perform set_config('dogovor.contact_result','PASS: owner/editor access, viewer read-only, unrelated account isolation, attribution retained',true);
 end;
end $$;
select current_setting('dogovor.contact_result',true) as result;
rollback;
