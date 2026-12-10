-- Rent Reveal: run this whole file once in the Supabase SQL editor.

create table public.reports (
  id         bigint generated always as identity primary key,
  device_id  uuid not null unique,
  district   text not null check (district in (
    'tevragh_zeina', 'ksar', 'sebkha', 'teyarett', 'dar_naim',
    'toujounine', 'arafat', 'el_mina', 'riyadh')),
  home_type  text not null check (home_type in ('room', 'apartment', 'house')),
  bracket    smallint not null check (bracket between 1 and 6),
  is_example boolean not null default false,
  changes    smallint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- What phones are allowed to see. It is refreshed only every 5 new or changed
-- reports, so nobody can watch a count move and learn one person's answer.
create table public.published (
  district  text not null,            -- '*' means the whole city
  home_type text not null,
  counts    integer[] not null,       -- number of reports in brackets 1..6
  pending   integer not null default 0,
  primary key (district, home_type)
);

-- RLS on with no policies: the public key cannot read or write either table.
alter table public.reports   enable row level security;
alter table public.published enable row level security;
revoke all on public.reports, public.published from anon, authenticated;

-- Count one new or changed report for a group, and republish when due.
create function public.touch_group(p_district text, p_type text)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_counts  integer[];
  v_total   integer;
  v_pending integer;
begin
  insert into public.published (district, home_type, counts, pending)
  values (p_district, p_type, array[0,0,0,0,0,0], 1)
  on conflict (district, home_type)
  do update set pending = public.published.pending + 1
  returning pending into v_pending;

  if v_pending < 5 then
    return;
  end if;

  select array_agg(c.n order by c.b), sum(c.n)
    into v_counts, v_total
  from (
    select b, count(r.id)::integer as n
    from generate_series(1, 6) as b
    left join public.reports r
      on r.bracket = b
     and r.home_type = p_type
     and (p_district = '*' or r.district = p_district)
     and not r.is_example
    group by b
  ) as c;

  if v_total >= 5 then
    update public.published set counts = v_counts, pending = 0
    where district = p_district and home_type = p_type;
  else
    update public.published set counts = array[0,0,0,0,0,0], pending = 0
    where district = p_district and home_type = p_type;
  end if;
end;
$$;

-- Less / same / more for one choice: district, then city, then example data.
create function public.get_summary(p_district text, p_type text, p_bracket integer)
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_counts integer[];
  v_level  text := 'district';
  v_total  integer;
begin
  select counts into v_counts from public.published
  where district = p_district and home_type = p_type;

  if v_counts is null or (select sum(x) from unnest(v_counts) as x) < 5 then
    v_level := 'city';
    select counts into v_counts from public.published
    where district = '*' and home_type = p_type;
  end if;

  if v_counts is null or (select sum(x) from unnest(v_counts) as x) < 5 then
    v_level := 'example';
    select array_agg(c.n order by c.b) into v_counts
    from (
      select b, count(r.id)::integer as n
      from generate_series(1, 6) as b
      left join public.reports r
        on r.bracket = b and r.home_type = p_type
       and r.district = p_district and r.is_example
      group by b
    ) as c;
  end if;

  select sum(x) into v_total from unnest(v_counts) as x;

  return json_build_object(
    'level', v_level,
    'total', v_total,
    'less',  (select coalesce(sum(x), 0) from unnest(v_counts) with ordinality as u(x, i) where i < p_bracket),
    'same',  coalesce(v_counts[p_bracket], 0),
    'more',  (select coalesce(sum(x), 0) from unnest(v_counts) with ordinality as u(x, i) where i > p_bracket)
  );
end;
$$;

-- Save or replace this browser's report, then return the summary.
create function public.submit_report(
  p_device uuid, p_district text, p_type text, p_bracket integer)
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old public.reports;
begin
  -- One writer at a time, so the batch counters stay exact.
  perform pg_catalog.pg_advisory_xact_lock(1);

  select * into v_old from public.reports where device_id = p_device;

  if v_old.id is null then
    insert into public.reports (device_id, district, home_type, bracket)
    values (p_device, p_district, p_type, p_bracket);
    perform public.touch_group(p_district, p_type);
    perform public.touch_group('*', p_type);

  elsif (v_old.district, v_old.home_type, v_old.bracket::integer)
        is distinct from (p_district, p_type, p_bracket) then
    if v_old.changes >= 5 then
      raise exception 'too_many_changes';
    end if;
    update public.reports
    set district = p_district, home_type = p_type, bracket = p_bracket,
        changes = changes + 1, updated_at = now()
    where id = v_old.id;
    perform public.touch_group(p_district, p_type);
    perform public.touch_group('*', p_type);
    if v_old.district <> p_district or v_old.home_type <> p_type then
      perform public.touch_group(v_old.district, v_old.home_type);
    end if;
    if v_old.home_type <> p_type then
      perform public.touch_group('*', v_old.home_type);
    end if;
  end if;

  return public.get_summary(p_district, p_type, p_bracket);
end;
$$;

-- Number of real reports. A total only, no values.
create function public.get_count()
returns integer
language sql
security definer
set search_path = ''
as $$
  select count(*)::integer from public.reports where not is_example;
$$;

-- Only these three functions are callable with the public key.
revoke execute on function public.touch_group(text, text) from public, anon, authenticated;
revoke execute on function public.get_summary(text, text, integer) from public;
revoke execute on function public.submit_report(uuid, text, text, integer) from public;
grant execute on function public.get_summary(text, text, integer) to anon;
grant execute on function public.submit_report(uuid, text, text, integer) to anon;

revoke execute on function public.get_count() from public;
grant execute on function public.get_count() to anon;

-- Fake starter data, always labelled EXAMPLE and never counted as real.
-- 6 random reports per district and home type. "base" is the typical range:
-- Tevragh Zeina at the top of the pyramid, the outer districts cheapest.
insert into public.reports (device_id, district, home_type, bracket, is_example)
select gen_random_uuid(), d.code, t.home_type,
       greatest(1, least(6, d.base + floor(random() * 3)::integer - 1)),
       true
from (values ('tevragh_zeina', 5), ('ksar', 4), ('teyarett', 4),
             ('sebkha', 3), ('el_mina', 3), ('dar_naim', 3),
             ('toujounine', 2), ('arafat', 2), ('riyadh', 2)) as d(code, base)
cross join (values ('room'), ('apartment'), ('house')) as t(home_type)
cross join generate_series(1, 6);
