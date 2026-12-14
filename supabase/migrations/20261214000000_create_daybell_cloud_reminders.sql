create table if not exists public.daybell_reminders (
  user_id uuid not null references auth.users(id) on delete cascade,
  reminder_id text not null,
  title text not null,
  trigger_at bigint not null,
  repeat_daily boolean not null default false,
  snooze_enabled boolean not null default true,
  snooze_minutes integer not null default 5 check (snooze_minutes between 1 and 60),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, reminder_id)
);
create index if not exists daybell_reminders_user_trigger_idx
  on public.daybell_reminders (user_id, trigger_at);
alter table public.daybell_reminders enable row level security;
revoke all on public.daybell_reminders from anon;
grant select, insert, update, delete on public.daybell_reminders to authenticated;
create policy "Users can view their own DayBell reminders"
  on public.daybell_reminders for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "Users can create their own DayBell reminders"
  on public.daybell_reminders for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "Users can update their own DayBell reminders"
  on public.daybell_reminders for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "Users can delete their own DayBell reminders"
  on public.daybell_reminders for delete to authenticated
  using ((select auth.uid()) = user_id);