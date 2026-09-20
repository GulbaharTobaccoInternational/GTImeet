create table if not exists public.translation_requests (
 id uuid primary key, meeting_id uuid not null references public.meetings(id),
 reserved_usd numeric not null default 0.004, charged_usd numeric,
 created_at timestamptz not null default now(), closed_at timestamptz
);
alter table public.translation_requests enable row level security;
revoke all on public.translation_requests from anon,authenticated;
grant all on public.translation_requests to service_role;
create or replace function public.gti_open_translation(rid uuid, mid uuid, pid uuid, maximum numeric) returns text language plpgsql security definer set search_path=public as $$
begin
 if not gti_rate_limit('live-translate:'||pid::text,240,60) then return 'rate'; end if;
 update ai_budget set reserved_usd=reserved_usd+0.004 where id=1 and reserved_usd+0.004<=maximum;
 if not found then return 'budget'; end if;
 insert into translation_requests(id,meeting_id) values(rid,mid);
 return 'ok';
end $$;
create or replace function public.gti_close_translation(rid uuid, charge numeric) returns boolean language plpgsql security definer set search_path=public as $$
declare held numeric;
begin
 select reserved_usd into held from translation_requests where id=rid and closed_at is null for update;
 if not found then return false; end if;
 update ai_budget set reserved_usd=greatest(0,reserved_usd-held+least(held,greatest(0,charge))) where id=1;
 update translation_requests set charged_usd=least(held,greatest(0,charge)),closed_at=now() where id=rid;
 return true;
end $$;
revoke all on function public.gti_open_translation(uuid,uuid,uuid,numeric) from public,anon,authenticated;
revoke all on function public.gti_close_translation(uuid,numeric) from public,anon,authenticated;
grant execute on function public.gti_open_translation(uuid,uuid,uuid,numeric) to service_role;
grant execute on function public.gti_close_translation(uuid,numeric) to service_role;
