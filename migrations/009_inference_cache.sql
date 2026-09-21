begin;
create or replace function public.gti_complete_repair(segment text,display text,spans jsonb)
returns void language plpgsql security definer set search_path=public as $$
declare source public.transcript_segments;
begin
 select * into source from transcript_segments where id=segment for update;
 if not found or source.repair_checked then return;end if;
 update transcript_segments set display_original=display,inferred_spans=spans,repair_checked=true,
 translations=case when display is not null then '{}'::jsonb else translations end,
 translation_spans=case when display is not null then '{}'::jsonb else translation_spans end where id=segment;
 if display is not null then delete from turn_translations where meeting_id=source.meeting_id and first_id like source.participant_id::text||':%';end if;
end $$;
create or replace function public.gti_save_translation_checked(segment text,lang text,translated text,spans jsonb,source_text text)
returns boolean language plpgsql security definer set search_path=public as $$
begin
 update transcript_segments set translations=translations||jsonb_build_object(lang,translated),translation_spans=translation_spans||jsonb_build_object(lang,spans)
 where id=segment and coalesce(display_original,original)=source_text;
 return found;
end $$;
revoke all on function public.gti_complete_repair(text,text,jsonb) from public,anon,authenticated;
grant execute on function public.gti_complete_repair(text,text,jsonb) to service_role;
revoke all on function public.gti_save_translation_checked(text,text,text,jsonb,text) from public,anon,authenticated;
grant execute on function public.gti_save_translation_checked(text,text,text,jsonb,text) to service_role;
commit;
