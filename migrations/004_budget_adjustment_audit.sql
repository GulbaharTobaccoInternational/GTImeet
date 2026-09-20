create table if not exists public.ai_budget_adjustments(id text primary key,amount_usd numeric not null,reason text not null,evidence jsonb not null,created_at timestamptz not null default now());
alter table public.ai_budget_adjustments enable row level security;
revoke all on public.ai_budget_adjustments from anon,authenticated;
grant all on public.ai_budget_adjustments to service_role;
