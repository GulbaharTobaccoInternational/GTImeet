create extension if not exists pgcrypto;
create table if not exists public.meetings (
 id uuid primary key default gen_random_uuid(), code text unique not null,
 title text not null default 'Design review', status text not null default 'active' check(status in ('active','ended')),
 host_id uuid not null, started_at timestamptz not null default now(), ended_at timestamptz,
 presentation jsonb not null default '{"fileId":null,"page":1,"zoom":1,"pan":{"x":0,"y":0},"presenterId":null}', revision integer not null default 0,
 summary_status text not null default 'pending' check(summary_status in ('pending','generating','ready','failed')),
 summary_started_at timestamptz
);
create table if not exists public.participants (
 id uuid primary key, meeting_id uuid references public.meetings(id) on delete cascade not null,
 name text not null check(length(name) between 1 and 80), joined_at timestamptz not null default now(), last_seen timestamptz not null default now(), caption_language text not null default 'en'
);
create table if not exists public.transcript_segments (
 id text primary key, meeting_id uuid references public.meetings(id) on delete cascade not null,
 participant_id uuid references public.participants(id) not null, speaker text not null, original text not null,
 language text not null default 'auto', translations jsonb not null default '{}', created_at timestamptz not null default now()
);
create index if not exists segments_meeting_time on public.transcript_segments(meeting_id,created_at);
create table if not exists public.meeting_files (
 id uuid primary key, meeting_id uuid references public.meetings(id) on delete cascade not null,
 name text not null, mime text not null, path text not null, size bigint not null, created_at timestamptz not null default now()
);
create table if not exists public.annotations (
 id uuid primary key, meeting_id uuid references public.meetings(id) on delete cascade not null,
 file_id uuid references public.meeting_files(id) on delete cascade not null, page integer not null,
 participant_id uuid references public.participants(id) not null, kind text not null,
 points jsonb not null, text text, color text not null, created_at timestamptz not null default now()
);
create table if not exists public.snapshots (
 id uuid primary key, meeting_id uuid references public.meetings(id) on delete cascade not null,
 file_id uuid references public.meeting_files(id) not null, page integer not null, path text not null,
 note text not null default '', decision text check(decision in ('approved','changes')),
 view jsonb not null, annotations jsonb not null, created_at timestamptz not null default now()
);
create table if not exists public.meeting_summaries (
 meeting_id uuid primary key references public.meetings(id) on delete cascade, content jsonb not null, created_at timestamptz not null default now()
);
create table if not exists public.request_limits (key text primary key, count integer not null default 0, expires_at timestamptz not null);
create table if not exists public.ai_budget (id integer primary key check(id=1), reserved_usd numeric not null default 0);
insert into public.ai_budget(id) values(1) on conflict do nothing;
create or replace function public.gti_rate_limit(k text, maximum integer, window_seconds integer) returns boolean language plpgsql security definer set search_path=public as $$
declare n integer;
begin
 insert into request_limits(key,count,expires_at) values(k,1,now()+make_interval(secs=>window_seconds))
 on conflict(key) do update set count=case when request_limits.expires_at<now() then 1 else request_limits.count+1 end,
 expires_at=case when request_limits.expires_at<now() then now()+make_interval(secs=>window_seconds) else request_limits.expires_at end returning count into n;
 return n<=maximum;
end $$;
create or replace function public.gti_reserve_ai(amount numeric, maximum numeric) returns boolean language plpgsql security definer set search_path=public as $$
begin update ai_budget set reserved_usd=reserved_usd+amount where id=1 and reserved_usd+amount<=maximum;return found;end $$;
create or replace function public.gti_save_translation(segment text, lang text, translated text) returns void language sql security definer set search_path=public as $$
 update transcript_segments set translations=translations || jsonb_build_object(lang,translated) where id=segment;
$$;
create or replace function public.gti_set_presentation(mid uuid, actor uuid, expected integer, state jsonb, handover boolean default false) returns setof public.meetings language plpgsql security definer set search_path=public as $$
begin
 return query update meetings set presentation=state,revision=revision+1 where id=mid and status='active' and revision=expected
 and ((presentation->>'presenterId') is null or (presentation->>'presenterId')=actor::text or not exists(select 1 from participants where id=(presentation->>'presenterId')::uuid and last_seen>now()-interval '90 seconds'))
 and (state->>'presenterId'=actor::text or state->>'presenterId' is null or handover)
 returning *;
end $$;
do $$ declare t text; begin
 foreach t in array array['meetings','participants','transcript_segments','meeting_files','annotations','snapshots','meeting_summaries','request_limits','ai_budget'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from anon, authenticated',t);
 execute format('grant all on public.%I to service_role',t);
 end loop;
end $$;
revoke all on function public.gti_rate_limit(text,integer,integer) from public, anon, authenticated;
revoke all on function public.gti_reserve_ai(numeric,numeric) from public, anon, authenticated;
revoke all on function public.gti_save_translation(text,text,text) from public, anon, authenticated;
revoke all on function public.gti_set_presentation(uuid,uuid,integer,jsonb,boolean) from public, anon, authenticated;
grant execute on function public.gti_rate_limit(text,integer,integer) to service_role;
grant execute on function public.gti_reserve_ai(numeric,numeric) to service_role;
grant execute on function public.gti_save_translation(text,text,text) to service_role;
grant execute on function public.gti_set_presentation(uuid,uuid,integer,jsonb,boolean) to service_role;
