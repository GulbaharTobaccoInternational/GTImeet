import {env as e,request} from './env.mjs';import {readFileSync,writeFileSync} from 'node:fs';
const {a,b}=JSON.parse(readFileSync('.local/e2e-pair.json','utf8'));const report=JSON.parse(readFileSync('.local/e2e-report.json','utf8'));if(report.report.some(x=>x.status!=='passed'))throw new Error('The recorded test did not complete successfully.');
const ids=[a.meeting.id,a.participant.id,b.participant.id];if(ids.some(id=>!/^[-a-f0-9]{36}$/.test(id)))throw new Error('Invalid test evidence');
const query=`do $$ declare elapsed numeric; begin
select extract(epoch from(ended_at-started_at)) into elapsed from meetings where id='${a.meeting.id}' and status='ended';
if elapsed is null or elapsed>180 then raise exception 'Test timing does not match the evidence'; end if;
if (select count from request_limits where key='speech:${a.participant.id}')<>1 or (select count from request_limits where key='speech:${b.participant.id}')<>2 then raise exception 'Speech reservation evidence does not match';end if;
if not exists(select 1 from ai_budget_adjustments where id='reconcile-completed-e2e-${a.meeting.id}') then
insert into ai_budget_adjustments(id,amount_usd,reason,evidence) values('reconcile-completed-e2e-${a.meeting.id}',-3.90,'Release unused parts of three $1.50 speech reservations from the completed production E2E test. Retain $0.60, more than ten minutes per connection at $0.017/min. All other historical reservations are unchanged.',jsonb_build_object('meeting_id','${a.meeting.id}','successful_sessions',3,'meeting_duration_seconds',elapsed,'original_reserved_usd',4.5,'retained_upper_bound_usd',0.6));
update ai_budget set reserved_usd=greatest(0,reserved_usd-3.90) where id=1;
end if;end $$; select reserved_usd from ai_budget where id=1;`;
const r=await request(`https://api.supabase.com/v1/projects/${e.SUPABASE_PROJECT_REF}/database/query`,{method:'POST',headers:{Authorization:`Bearer ${e.SUPABASE_ACCESS_TOKEN}`,'Content-Type':'application/json'},body:JSON.stringify({query})});console.log('Known test reservation reconciliation',r.status,r.data);if(r.status>=300)process.exitCode=1;else writeFileSync('.local/budget-reconciliation.json',JSON.stringify({at:new Date().toISOString(),releasedUnusedReservation:3.9,retainedTestUpperBound:.6,limitUnchanged:30,meetingId:a.meeting.id,result:r.data},null,2),{mode:0o600});
