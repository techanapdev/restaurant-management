-- The shop's print bridge asked for work every two seconds, all day. Now the database tells it when a
-- slip is waiting, over Realtime, and it asks only now and then in case a message was missed.
-- The message is empty: slips are still handed out only to the bridge's own token.

-- Hard to guess, so that nobody else can listen in on how often a shop prints.
alter table public.print_bridges add column nudge_channel uuid not null default gen_random_uuid();

create function app.nudge_print_bridges() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  c uuid;
begin
  for c in select nudge_channel from public.print_bridges where branch_id = new.branch_id and revoked_at is null loop
    perform realtime.send('{}'::jsonb, 'job', 'print:' || c, false);
  end loop;
  return null;
exception when others then
  -- Never hold up an order or a bill: the bridge finds the slip on its next look.
  return null;
end $$;
revoke all on function app.nudge_print_bridges() from public, anon, authenticated;

create trigger nudge_new after insert on public.print_jobs
  for each row when (new.status = 'queued') execute function app.nudge_print_bridges();
-- Printed again by hand, or moved to another printer.
create trigger nudge_again after update of status on public.print_jobs
  for each row when (new.status = 'queued' and new.claimed_at is null) execute function app.nudge_print_bridges();

-- Where this bridge listens. Same check as claiming jobs.
create function public.bridge_nudge_channel(p_token text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  br public.print_bridges := app.bridge_by_token(p_token);
begin
  return 'print:' || br.nudge_channel;
end $$;
revoke all on function public.bridge_nudge_channel(text) from public;
grant execute on function public.bridge_nudge_channel(text) to anon, authenticated, service_role;
