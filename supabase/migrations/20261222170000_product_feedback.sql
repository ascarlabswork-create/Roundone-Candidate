-- Product feedback from the in-app Feedback menu (candidate and interviewer).
create table if not exists public.product_feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  persona text not null check (persona in ('candidate', 'interviewer')),
  rating integer check (rating is null or (rating >= 1 and rating <= 5)),
  message text not null check (char_length(btrim(message)) between 1 and 4000),
  created_at timestamptz not null default now()
);

create index if not exists product_feedback_user_id_idx on public.product_feedback (user_id, created_at desc);

alter table public.product_feedback enable row level security;

drop policy if exists product_feedback_insert_own on public.product_feedback;
create policy product_feedback_insert_own
  on public.product_feedback
  for insert
  to authenticated
  with check (user_id = auth.uid());

drop policy if exists product_feedback_select_own on public.product_feedback;
create policy product_feedback_select_own
  on public.product_feedback
  for select
  to authenticated
  using (user_id = auth.uid());
