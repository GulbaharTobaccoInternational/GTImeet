create table if not exists public.speech_streams (
 id uuid primary key, meeting_id uuid not null references public.meetings(id), participant_id uuid not null references public.participants(id),
 opened_at timestamptz not null default now(), updated_at timestamptz not null default now(), closed_at timestamptz,
 audio_bytes bigint not null default 0, reserved_usd numeric not null default 0, charged_usd numeric, status text not null default 'open'
);
alter table public.speech_streams enable row level security;
revoke all on public.speech_streams from anon, authenticated;
grant all on public.speech_streams to service_role;
create or replace function public.gti_open_speech_stream(sid uuid, mid uuid, pid uuid, maximum numeric) returns boolean language plpgsql security definer set search_path=public as $$
begin
 if exists(select 1 from speech_streams where id=sid) then return false; end if;
 update ai_budget set reserved_usd=reserved_usd+0.03 where id=1 and reserved_usd+0.03<=maximum;
 if not found then return false; end if;
 insert into speech_streams(id,meeting_id,participant_id,reserved_usd) values(sid,mid,pid,0.03);
 return true;
end $$;
create or replace function public.gti_extend_speech_stream(sid uuid, maximum numeric) returns boolean language plpgsql security definer set search_path=public as $$
begin
 perform 1 from speech_streams where id=sid and status='open' for update;
 if not found then return false;end if;
 update ai_budget set reserved_usd=reserved_usd+0.03 where id=1 and reserved_usd+0.03<=maximum;
 if not found then return false;end if;
 update speech_streams set reserved_usd=reserved_usd+0.03,updated_at=now() where id=sid;
 return true;
end $$;
create or replace function public.gti_close_speech_stream(sid uuid, bytes bigint) returns boolean language plpgsql security definer set search_path=public as $$
declare held numeric; charge numeric;
begin
 select reserved_usd into held from speech_streams where id=sid and status='open' for update;
 if not found then return false;end if;
 -- 24 kHz mono PCM16; documented $0.017/min, plus one second and $0.001 margin.
 charge:=least(held,case when bytes>0 then ceil(bytes/48000.0+1)*0.017/60+0.001 else 0 end);
 update ai_budget set reserved_usd=greatest(0,reserved_usd-held+charge) where id=1;
 update speech_streams set audio_bytes=greatest(0,bytes),charged_usd=charge,status='closed',closed_at=now(),updated_at=now() where id=sid;
 return true;
end $$;
revoke all on function public.gti_open_speech_stream(uuid,uuid,uuid,numeric) from public,anon,authenticated;
revoke all on function public.gti_extend_speech_stream(uuid,numeric) from public,anon,authenticated;
revoke all on function public.gti_close_speech_stream(uuid,bigint) from public,anon,authenticated;
grant execute on function public.gti_open_speech_stream(uuid,uuid,uuid,numeric) to service_role;
grant execute on function public.gti_extend_speech_stream(uuid,numeric) to service_role;
grant execute on function public.gti_close_speech_stream(uuid,bigint) to service_role;
