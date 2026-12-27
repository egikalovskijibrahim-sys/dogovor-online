-- Isolated review acceptance test. All test data is rolled back.
begin;
do $$
declare
 o uuid:=gen_random_uuid(); v uuid:=gen_random_uuid(); x uuid:=gen_random_uuid();
 w uuid; d uuid; f text; g text; invite text; denied boolean;
 original jsonb:='{"title":"QA","sections":[{"title":"Terms","text":"Original"}]}'::jsonb;
 changed jsonb:='{"title":"QA","sections":[{"title":"Terms","text":"Revised"}]}'::jsonb;
begin
 begin
  insert into auth.users(id,email,email_confirmed_at,aud,role)
  select id,'qa-'||id||'@example.invalid',now(),'authenticated','authenticated' from unnest(array[o,v,x]) id;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub',o::text,true);
  w:=public.create_my_workspace('QA approval');
  insert into public.documents(workspace_id,created_by,template_slug,title,content,local_status)
  values(w,o,'raspiska-dolga','QA approval',original,'ready') returning id into d;
  invite:=public.create_workspace_invite(w,'qa-'||v||'@example.invalid','viewer');
  perform set_config('request.jwt.claim.sub',v::text,true);
  perform public.accept_workspace_invite(invite);
  denied:=false;
  begin perform public.create_document_share(d,'full'); exception when raise_exception then denied:=true; end;
  if not denied then raise exception 'Viewer created a review link'; end if;
  perform set_config('request.jwt.claim.sub',x::text,true);
  if exists(select 1 from public.documents where id=d) then raise exception 'Unrelated user read document'; end if;
  denied:=false;
  begin perform public.create_document_share(d,'full'); exception when raise_exception then denied:=true; end;
  if not denied then raise exception 'Unrelated user created a review link'; end if;
  perform set_config('request.jwt.claim.sub',o::text,true);
  f:=public.create_document_share(d,'fields');
  g:=public.create_document_share(d,'full');
  if not exists(select 1 from public.documents where id=d and status='in_review') then raise exception 'Review status not set'; end if;
  execute 'set local role anon';
  perform set_config('request.jwt.claim.sub','',true);
  if (public.get_shared_document(f)->'content') is distinct from original then raise exception 'Shared content mismatch'; end if;
  if not public.acquire_shared_document_lock(f) then raise exception 'Lock failed'; end if;
  if public.acquire_shared_document_lock(g) then raise exception 'Conflicting lock allowed'; end if;
  denied:=false;
  begin perform public.submit_shared_review(f,changed,'approved','',1); exception when raise_exception then denied:=true; end;
  if not denied then raise exception 'Read-only link changed text'; end if;
  denied:=false;
  begin perform public.submit_shared_review(f,original,'approved','',0); exception when raise_exception then denied:=true; end;
  if not denied then raise exception 'Stale version accepted'; end if;
  if (public.submit_shared_review(f,original,'changes_requested','Please revise',1)->>'version')::integer<>2 then raise exception 'Review version not incremented'; end if;
  denied:=false;
  begin perform public.get_shared_document(f); exception when raise_exception then denied:=true; end;
  if not denied then raise exception 'Completed link still accessible'; end if;
  if not public.acquire_shared_document_lock(g) then raise exception 'Lock not released after decision'; end if;
  denied:=false;
  begin perform public.submit_shared_review(g,jsonb_set(changed,'{title}','"Unauthorized"'::jsonb),'approved','',2); exception when raise_exception then denied:=true; end;
  if not denied then raise exception 'Full link changed protected metadata'; end if;
  if (public.submit_shared_review(g,changed,'approved','Accepted',2)->>'version')::integer<>3 then raise exception 'Approval version not incremented'; end if;
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub',o::text,true);
  if not exists(select 1 from public.documents where id=d and content=changed and version=3 and status='approved') then raise exception 'Approved version not saved'; end if;
  if (select count(*) from public.document_reviews where document_id=d)<>2 then raise exception 'History count mismatch'; end if;
  if not exists(select 1 from public.document_reviews where document_id=d and version=2 and decision='changes_requested' and comment='Please revise' and content_snapshot=original) then raise exception 'First review history missing'; end if;
  if not exists(select 1 from public.document_reviews where document_id=d and version=3 and decision='approved' and comment='Accepted' and content_snapshot=changed) then raise exception 'Approval history missing'; end if;
  perform set_config('request.jwt.claim.sub',v::text,true);
  if (select count(*) from public.document_reviews where document_id=d)<>2 then raise exception 'Viewer cannot see history'; end if;
  perform set_config('request.jwt.claim.sub',x::text,true);
  if exists(select 1 from public.document_reviews where document_id=d) then raise exception 'Unrelated user read review history'; end if;
  raise exception using errcode='PZ001',message='rollback test fixtures';
 exception when sqlstate 'PZ001' then
  perform set_config('dogovor.approval_result','PASS: invitations, access control, read-only and full review, lock conflict, stale version, one-use links, comments, history and approved content',true);
 end;
end $$;
select current_setting('dogovor.approval_result',true) as result;
rollback;
