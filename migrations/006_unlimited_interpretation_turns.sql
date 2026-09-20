-- Runtime no longer calls legacy accounting functions. Retain them for older deployment compatibility.
-- This view groups canonical chunks; there is no second transcript to diverge.
create or replace view public.transcript_turns with (security_invoker=true) as
with boundaries as (
 select *,case when lag(participant_id) over(partition by meeting_id order by created_at,id)=participant_id then 0 else 1 end boundary from public.transcript_segments
), grouped as (
 select *,sum(boundary) over(partition by meeting_id order by created_at,id) turn_number from boundaries
)
select meeting_id,turn_number,participant_id,(array_agg(id order by created_at,id))[1] id,
 (array_agg(speaker order by created_at,id))[1] speaker,min(created_at) created_at,
 array_agg(id order by created_at,id) segment_ids,string_agg(original,E'\n' order by created_at,id) original
from grouped group by meeting_id,turn_number,participant_id;
revoke all on public.transcript_turns from anon,authenticated;
grant select on public.transcript_turns to service_role;
create table if not exists public.turn_translations (
 meeting_id uuid not null references public.meetings(id),first_id text not null,last_id text not null,
 language text not null,text text not null,created_at timestamptz not null default now(),
 primary key(meeting_id,first_id,last_id,language)
);
alter table public.turn_translations enable row level security;
revoke all on public.turn_translations from anon,authenticated;
grant all on public.turn_translations to service_role;
