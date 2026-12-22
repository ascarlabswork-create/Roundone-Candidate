-- Exit survey sent after a candidate or interviewer deletes their account.
-- Only the exit-survey Edge Function (service role) reads or writes this table.
-- email and user_id are cleared as soon as the confirmation email is sent,
-- so submitted answers are not linked back to a person.

create table public.account_exit_surveys (
  id uuid primary key default gen_random_uuid(),
  app text not null check (app in ('candidate', 'interviewer')),
  user_id uuid,
  email text,
  send_key_hash text not null,
  survey_origin text,
  token_hash text unique,
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  submitted_at timestamptz,
  answers jsonb,
  constraint account_exit_surveys_answers_object check (answers is null or jsonb_typeof(answers) = 'object')
);

create index account_exit_surveys_app_submitted_idx
  on public.account_exit_surveys (app, submitted_at desc)
  where submitted_at is not null;

alter table public.account_exit_surveys enable row level security;

revoke all on table public.account_exit_surveys from anon, authenticated;
