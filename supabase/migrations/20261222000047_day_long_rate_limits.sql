-- Rate limits may count over a whole day. The limit on bookings per phone number
-- (5 a day) asked for that, and the one-hour maximum of 0034 refused it, so it
-- never counted. Everything else is as in 0034.
create or replace function public.rate_limit_hit(
  p_bucket text, p_key text, p_limit int, p_window_seconds int default 60
) returns int
language plpgsql security definer set search_path = '' as $$
declare
  v_start timestamptz;
  v_hits  int;
begin
  if p_bucket is null or p_bucket !~ '^[a-z_]{1,40}$'
     or p_limit is null or p_limit < 1
     or p_window_seconds is null or p_window_seconds not between 1 and 86400 then
    raise exception 'bad rate limit arguments' using errcode = '22023';
  end if;

  v_start := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);

  -- Keep the table small: nothing older than the previous window is needed.
  delete from app.rate_limit_hits
   where bucket = p_bucket and window_start < v_start - make_interval(secs => p_window_seconds);

  insert into app.rate_limit_hits as h (bucket, key_hash, window_start)
  values (p_bucket, encode(extensions.digest(coalesce(p_key, ''), 'sha256'), 'hex'), v_start)
  on conflict (bucket, key_hash, window_start) do update set hits = h.hits + 1
  returning hits into v_hits;

  if v_hits <= p_limit then
    return 0;
  end if;
  return greatest(1, ceil(extract(epoch from v_start + make_interval(secs => p_window_seconds) - now())))::int;
end $$;
