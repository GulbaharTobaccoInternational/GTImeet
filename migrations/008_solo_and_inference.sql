begin;
alter table public.meetings add column if not exists solo_speaker_id uuid;
alter table public.meetings add column if not exists solo_revision integer not null default 0;
alter table public.meetings add column if not exists solo_started_at timestamptz;
alter table public.meetings add column if not exists solo_prior_mics jsonb not null default '{}'::jsonb;
alter table public.meetings add column if not exists solo_applied boolean not null default true;
alter table public.meetings add column if not exists solo_missing_since timestamptz;
alter table public.meetings add column if not exists solo_checked_at timestamptz;
alter table public.meetings add column if not exists solo_lock uuid;
alter table public.meetings add column if not exists solo_lock_until timestamptz;
-- Raw original is immutable. Repairs and aligned translated spans are derived evidence.
alter table public.transcript_segments add column if not exists display_original text;
alter table public.transcript_segments add column if not exists inferred_spans jsonb not null default '[]'::jsonb;
alter table public.transcript_segments add column if not exists translation_spans jsonb not null default '{}'::jsonb;
alter table public.transcript_segments add column if not exists repair_checked boolean not null default false;
create or replace function public.gti_claim_solo(mid uuid,actor uuid,speaker uuid,expected integer,operation uuid,prior jsonb,system_action boolean default false)
returns setof public.meetings language plpgsql security definer set search_path=public as $$
declare current_meeting public.meetings;
begin
 select * into current_meeting from meetings where id=mid and status='active' for update;
 if not found or current_meeting.solo_revision<>expected or current_meeting.solo_lock_until>now() then return;end if;
 if not system_action and not (current_meeting.host_id=actor or (speaker is null and current_meeting.solo_speaker_id=actor)) then raise exception 'solo_not_authorized';end if;
 if speaker is not null and not exists(select 1 from participants where id=speaker and meeting_id=mid) then raise exception 'solo_invalid_speaker';end if;
 return query update meetings set solo_speaker_id=speaker,solo_revision=solo_revision+1,
 solo_prior_mics=case when current_meeting.solo_speaker_id is null and speaker is not null then prior else solo_prior_mics end,
 solo_started_at=case when speaker is not null then now() else null end,solo_applied=false,
 solo_missing_since=null,solo_checked_at=null,solo_lock=operation,solo_lock_until=now()+interval '30 seconds'
 where id=mid returning *;
end $$;
create or replace function public.gti_save_translation_spans(segment text,lang text,translated text,spans jsonb)
returns void language sql security definer set search_path=public as $$
 update transcript_segments set translations=translations||jsonb_build_object(lang,translated),translation_spans=translation_spans||jsonb_build_object(lang,spans) where id=segment;
$$;
revoke all on function public.gti_claim_solo(uuid,uuid,uuid,integer,uuid,jsonb,boolean) from public,anon,authenticated;
grant execute on function public.gti_claim_solo(uuid,uuid,uuid,integer,uuid,jsonb,boolean) to service_role;
revoke all on function public.gti_save_translation_spans(text,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.gti_save_translation_spans(text,text,text,jsonb) to service_role;
commit;
