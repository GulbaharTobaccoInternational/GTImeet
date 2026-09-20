begin;
alter table public.transcript_segments add column if not exists message_type text not null default 'spoken' check (message_type in ('spoken','typed'));
alter table public.participants add column if not exists hand_raised boolean not null default false;
-- Keep the existing view shape for older clients; typed messages start separate turns.
create or replace view public.transcript_turns with (security_invoker=true) as
with boundaries as (
 select *,case when lag(participant_id) over(partition by meeting_id order by created_at,id)=participant_id
 and lag(message_type) over(partition by meeting_id order by created_at,id)=message_type then 0 else 1 end boundary from public.transcript_segments
), grouped as (
 select *,sum(boundary) over(partition by meeting_id order by created_at,id) turn_number from boundaries
)
select meeting_id,turn_number,participant_id,(array_agg(id order by created_at,id))[1] id,
 (array_agg(speaker order by created_at,id))[1] speaker,min(created_at) created_at,
 array_agg(id order by created_at,id) segment_ids,string_agg(original,E'\n' order by created_at,id) original
from grouped group by meeting_id,turn_number,participant_id;
commit;
