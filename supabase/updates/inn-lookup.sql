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
