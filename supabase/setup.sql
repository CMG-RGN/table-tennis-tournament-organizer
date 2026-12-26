-- Table tennis tournament planner: database setup for a NEW Supabase project.
-- Paste the whole file into Supabase > SQL Editor and run it once.
-- Replace the e-mail address at the BOTTOM with your own first.
-- Already have a database from an earlier version? Run update.sql instead.
-- Error messages are in Turkish on purpose: the website shows them to its users.

-- ---------- Tables ----------
-- People who may enter data. Everyone else can only watch.
create table public.editors (
  email text primary key check (email = lower(btrim(email)))
);

create table public.players (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 2 and 60),
  rating int not null check (rating between 0 and 3500),
  matches int not null default 0 check (matches >= 0),
  wins int not null default 0 check (wins between 0 and matches),
  created_at timestamptz not null default now()
);
-- Names are unique regardless of case, including Turkish I/ı and İ/i.
create unique index players_name_key on public.players (lower(translate(btrim(name), 'Iİ', 'ıi')));

create table public.tournaments (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 80),
  type text not null constraint tournaments_type_check check (type in ('round_robin', 'groups')),
  tables int not null check (tables between 1 and 50),
  third_place boolean not null default false,        -- 3rd place match in the main bracket
  status text not null default 'draft' constraint tournaments_status_check check (status in ('draft', 'active', 'finished')),
  created_at timestamptz not null default now(),
  finished_at timestamptz,
  third_place_cons boolean not null default false,   -- 3rd place match in the consolation bracket
  tie_rule int not null default 2 check (tie_rule in (1, 2)),  -- ties of 3+: 2 = set difference, 1 = sets won (old tournaments)
  played_on date not null default (now() at time zone 'Europe/Istanbul')::date
    constraint tournaments_played_on_check check (played_on between '2000-01-01' and '2100-12-31')
);

create table public.entries (
  tournament_id uuid not null references public.tournaments on delete cascade,
  player_id uuid not null references public.players on delete restrict,
  rating_seed int not null,
  group_no int check (group_no >= 0),
  rating_before int,
  rating_after int,
  played int,
  won int,
  primary key (tournament_id, player_id)
);
create index on public.entries (player_id);

create table public.scores (
  tournament_id uuid not null references public.tournaments on delete cascade,
  match_key text not null,
  stage text not null constraint scores_stage_check check (stage in ('round_robin', 'group', 'main', 'consolation')),
  round int not null,                                -- 90 = 3rd place match
  slot int not null,
  p1 uuid not null,
  p2 uuid not null,
  s1 int not null,
  s2 int not null,
  walkover boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (tournament_id, match_key),
  foreign key (tournament_id, p1) references public.entries (tournament_id, player_id),
  foreign key (tournament_id, p2) references public.entries (tournament_id, player_id),
  check (p1 <> p2),
  check (greatest(s1, s2) = 3 and least(s1, s2) between 0 and 2)
);

-- Every rating a player has ever had. Rows are written only by the record_rating trigger.
create table public.rating_history (
  id bigint generated always as identity primary key,
  player_id uuid not null references public.players on delete cascade,
  tournament_id uuid references public.tournaments on delete cascade,
  kind text not null check (kind in ('start', 'manual', 'tournament')),
  rating int not null,
  on_date date not null,
  check ((kind = 'tournament') = (tournament_id is not null)),
  unique (player_id, tournament_id)
);
create index on public.rating_history (player_id, id);

-- ---------- Access: everyone reads, only addresses in "editors" can write ----------
create function public.is_editor() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.editors where email = lower(auth.jwt() ->> 'email'));
$$;
grant execute on function public.is_editor() to anon, authenticated;

alter table public.editors enable row level security;
alter table public.players enable row level security;
alter table public.tournaments enable row level security;
alter table public.entries enable row level security;
alter table public.scores enable row level security;
alter table public.rating_history enable row level security;
revoke all on public.editors, public.players, public.tournaments, public.entries, public.scores, public.rating_history from anon, authenticated;

do $$
declare t text;
begin
  foreach t in array array['players', 'tournaments', 'entries', 'scores'] loop
    execute format('create policy "anyone can read" on public.%I for select to anon, authenticated using (true)', t);
    execute format('create policy "editors can insert" on public.%I for insert to authenticated with check ((select public.is_editor()))', t);
    execute format('create policy "editors can update" on public.%I for update to authenticated using ((select public.is_editor())) with check ((select public.is_editor()))', t);
    execute format('create policy "editors can delete" on public.%I for delete to authenticated using ((select public.is_editor()))', t);
    execute format('grant select on public.%I to anon, authenticated', t);
    execute format('grant insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;
create policy "anyone can read" on public.rating_history for select to anon, authenticated using (true);
grant select on public.rating_history to anon, authenticated;

-- ---------- Rules: checked by the database whatever the screen shows ----------
create function public.check_score() returns trigger
language plpgsql set search_path = '' as $$
declare
  r public.scores := case when tg_op = 'DELETE' then old else new end;
  t public.tournaments;
  wrong int;
begin
  -- Puts writes to the same tournament in a queue.
  select * into t from public.tournaments where id = r.tournament_id for update;
  if not found then return old; end if;              -- the whole tournament is being deleted
  if t.status <> 'active' then
    raise exception 'Turnuva açık değil, skor değiştirilemez.';
  end if;
  if (t.type = 'round_robin') <> (r.stage = 'round_robin') then
    raise exception 'Bu maç bu turnuva türüne ait değil.';
  end if;
  if tg_op <> 'DELETE' and r.stage = 'group' then
    if (select count(distinct group_no) from public.entries where tournament_id = r.tournament_id) < 2 or exists (
      select 1 from public.entries where tournament_id = r.tournament_id group by group_no having count(*) not between 3 and 5) then
      raise exception 'Skor girmeden önce grupları düzeltin: en az 2 grup, her grupta 3–5 oyuncu olmalı.';
    end if;
    if (select count(distinct group_no) from public.entries where tournament_id = r.tournament_id and player_id in (r.p1, r.p2)) <> 1 then
      raise exception 'Ekran güncel değil. Sayfayı yenileyip tekrar deneyin.';
    end if;
  end if;
  if tg_op <> 'DELETE' and r.stage in ('main', 'consolation') then
    if (select count(*) from public.scores where tournament_id = r.tournament_id and stage = 'group')
       < (select sum(n * (n - 1) / 2) from (select count(*) n from public.entries where tournament_id = r.tournament_id group by group_no) g) then
      raise exception 'Grup maçları bitmeden eleme skoru girilemez.';
    end if;
    if r.round = 90 and not (case when r.stage = 'main' then t.third_place else t.third_place_cons end) then
      raise exception 'Bu tabloda 3.’lük maçı kapalı. Sayfayı yenileyip tekrar deneyin.';
    end if;
  end if;
  if r.stage = 'group' and exists (
    select 1 from public.scores where tournament_id = r.tournament_id and stage in ('main', 'consolation')) then
    raise exception 'Bu skor değiştirilemez. Eleme maçları başladı.';
  end if;
  if r.stage in ('main', 'consolation') then
    if r.round <> 90 and exists (
      select 1 from public.scores s where s.tournament_id = r.tournament_id and s.stage = r.stage
        and ((s.round = r.round + 1 and s.slot = r.slot / 2)
          or (s.round = 90 and (s.p1 in (r.p1, r.p2) or s.p2 in (r.p1, r.p2))))) then
      raise exception 'Bu skor değiştirilemez. Bu maçın sonucuna bağlı sonraki maç oynandı.';
    end if;
    -- Are the players really the winners of the previous matches? (Stops saves from an outdated screen.)
    if tg_op <> 'DELETE' and r.round between 1 and 89 then
      select count(*) into wrong from public.scores s
        where s.tournament_id = r.tournament_id and s.stage = r.stage and s.round = r.round - 1 and s.slot / 2 = r.slot
          and (case when s.s1 > s.s2 then s.p1 else s.p2 end) not in (r.p1, r.p2);
      if wrong > 0 then raise exception 'Ekran güncel değil. Sayfayı yenileyip tekrar deneyin.'; end if;
    end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  new.updated_at := clock_timestamp();
  return new;
end $$;
create trigger check_score before insert or update or delete on public.scores
  for each row execute function public.check_score();

create function public.check_entry() returns trigger
language plpgsql set search_path = '' as $$
declare tid uuid := case when tg_op = 'DELETE' then old.tournament_id else new.tournament_id end;
begin
  perform 1 from public.tournaments where id = tid for update;
  if not found then return old; end if;
  if tg_op = 'UPDATE' and new.group_no is not distinct from old.group_no and new.player_id = old.player_id then
    return new;                                      -- only the rating columns change
  end if;
  if exists (select 1 from public.scores where tournament_id = tid) then
    raise exception 'Skor girildikten sonra gruplar değiştirilemez.';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
create trigger check_entry before insert or update or delete on public.entries
  for each row execute function public.check_entry();

create function public.check_tournament() returns trigger
language plpgsql set search_path = '' as $$
declare other record;
begin
  if tg_op = 'DELETE' then
    if old.status = 'finished' then raise exception 'Bitmiş turnuva silinemez. Önce yeniden açın.'; end if;
    return old;
  end if;
  if exists (select 1 from public.scores where tournament_id = old.id and round = 90
      and ((stage = 'main' and new.third_place <> old.third_place) or (stage = 'consolation' and new.third_place_cons <> old.third_place_cons))) then
    raise exception '3.’lük maçı oynandı. Seçimi değiştirmek için önce o skoru silin.';
  end if;
  if (new.type <> old.type or new.tie_rule <> old.tie_rule or (new.tables <> old.tables and old.type = 'groups'))
     and exists (select 1 from public.scores where tournament_id = old.id) then
    raise exception 'Skor girildikten sonra bu ayar değiştirilemez.';
  end if;
  -- The date of a finished tournament can be corrected as long as the order in which ratings were processed stays true.
  if old.status = 'finished' and new.status = 'finished' and new.played_on <> old.played_on then
    if new.played_on > (now() at time zone 'Europe/Istanbul')::date then
      raise exception 'Bitmiş bir turnuvanın tarihi ileri bir gün olamaz.';
    end if;
    select o.name, o.played_on into other from public.tournaments o
      where o.status = 'finished' and o.id <> old.id
        and ((o.finished_at < old.finished_at and o.played_on > new.played_on) or (o.finished_at > old.finished_at and o.played_on < new.played_on))
        and exists (select 1 from public.entries a join public.entries b on b.player_id = a.player_id
          where a.tournament_id = o.id and b.tournament_id = old.id)
      order by o.played_on limit 1;
    if found then
      raise exception 'Bu tarih seçilemez: aynı oyuncuların "%" turnuvası (%) ile sırası değişir. Puanlar tarih sırasıyla işlendiği için önce turnuvaları yeniden açın.',
        other.name, to_char(other.played_on, 'DD.MM.YYYY');
    end if;
  end if;
  if (old.status = 'finished') <> (new.status = 'finished') and current_setting('app.finishing', true) is distinct from 'yes' then
    raise exception 'Turnuva yalnızca bitirme işlemiyle kapatılabilir.';
  end if;
  return new;
end $$;
create trigger check_tournament before update or delete on public.tournaments
  for each row execute function public.check_tournament();

-- Keeps the rating chart in step when the date of a finished tournament is corrected.
create function public.sync_history_date() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.rating_history set on_date = new.played_on where tournament_id = new.id;
  return null;
end $$;
create trigger sync_history_date after update of played_on on public.tournaments
  for each row when (new.played_on <> old.played_on) execute function public.sync_history_date();

-- ---------- Rating history ----------
-- app.rating_source tells why a rating changes: 'finish:<tournament>', 'reopen:<tournament>' or nothing (edited by hand).
create function public.record_rating() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  source text := coalesce(current_setting('app.rating_source', true), '');
  today date := (now() at time zone 'Europe/Istanbul')::date;
  tid uuid;
  latest public.rating_history;
begin
  if tg_op = 'INSERT' then
    insert into public.rating_history (player_id, kind, rating, on_date) values (new.id, 'start', new.rating, today);
  elsif source like 'finish:%' then
    tid := split_part(source, ':', 2)::uuid;
    insert into public.rating_history (player_id, tournament_id, kind, rating, on_date)
      select new.id, tid, 'tournament', new.rating, played_on from public.tournaments where id = tid;
  elsif source like 'reopen:%' then
    delete from public.rating_history where player_id = new.id and tournament_id = split_part(source, ':', 2)::uuid;
  elsif new.rating <> old.rating then
    -- Correcting a value typed earlier the same day replaces it instead of adding a point.
    select * into latest from public.rating_history where player_id = new.id order by id desc limit 1;
    if latest.kind in ('start', 'manual') and latest.on_date = today then
      update public.rating_history set rating = new.rating where id = latest.id;
    else
      insert into public.rating_history (player_id, kind, rating, on_date) values (new.id, 'manual', new.rating, today);
    end if;
  end if;
  return null;
end $$;
create trigger record_rating after insert or update of rating on public.players
  for each row execute function public.record_rating();

-- ---------- Finish / reopen a tournament (all ratings are written in one transaction) ----------
create function public.expected_matches(p_id uuid) returns int
language sql stable set search_path = '' as $$
  -- A knockout bracket has (players - 1) matches, plus the 3rd place match if there is one.
  select case when t.type = 'round_robin' then (select count(*) * (count(*) - 1) / 2 from public.entries where tournament_id = p_id)
    else g.group_matches + (2 * g.groups - 1) + (g.players - 2 * g.groups - 1)
      + (case when t.third_place then 1 else 0 end)
      + (case when t.third_place_cons and g.players - 2 * g.groups >= 4 then 1 else 0 end) end::int
  from public.tournaments t, (select count(*) groups, sum(n) players, sum(n * (n - 1) / 2) group_matches
    from (select count(*) n from public.entries where tournament_id = p_id group by group_no) x) g
  where t.id = p_id;
$$;

create function public.finish_tournament(p_id uuid, p_result jsonb, p_count int, p_latest timestamptz) returns void
language plpgsql set search_path = '' as $$
declare x record; t public.tournaments; later text; total int; latest timestamptz;
begin
  if not public.is_editor() then raise exception 'Bu işlem için yetkiniz yok.'; end if;
  select * into t from public.tournaments where id = p_id and status = 'active' for update;
  if not found then raise exception 'Turnuva açık değil.'; end if;
  if t.played_on > (now() at time zone 'Europe/Istanbul')::date then
    raise exception 'Turnuva tarihi ileri bir gün. Bitirmeden önce tarihi düzeltin.';
  end if;
  select count(*), max(updated_at) into total, latest from public.scores where tournament_id = p_id;
  if total = 0 or total <> p_count or latest <> p_latest
     or (select count(*) from public.entries where tournament_id = p_id) <> jsonb_array_length(p_result) then
    raise exception 'Skorlar az önce değişti. Sayfayı yenileyip tekrar deneyin.';
  end if;
  if total <> public.expected_matches(p_id) then
    raise exception 'Bütün maçlar oynanmadan turnuva bitirilemez.';
  end if;
  -- Ratings build on each other, so tournaments with shared players must be finished in date order.
  select o.name into later from public.tournaments o join public.entries e on e.tournament_id = o.id
    where o.status = 'finished' and o.played_on > t.played_on
      and e.player_id in (select player_id from public.entries where tournament_id = p_id)
    order by o.played_on desc, o.finished_at desc limit 1;
  if later is not null then
    raise exception 'Bu oyuncuların daha ileri tarihli "%" turnuvası bitirilmiş. Puanlar tarih sırasıyla işlendiği için önce onu yeniden açın.', later;
  end if;
  perform set_config('app.rating_source', 'finish:' || p_id, true);
  for x in select * from jsonb_to_recordset(p_result) as j(id uuid, before int, after int, matches int, wins int) order by id loop
    update public.players set rating = x.after, matches = matches + x.matches, wins = wins + x.wins
      where id = x.id and rating = x.before;
    if not found then raise exception 'Oyuncu puanları az önce değişti. Sayfayı yenileyip tekrar deneyin.'; end if;
    update public.entries set rating_before = x.before, rating_after = x.after, played = x.matches, won = x.wins
      where tournament_id = p_id and player_id = x.id;
    if not found then raise exception 'Oyuncu bu turnuvada değil.'; end if;
  end loop;
  perform set_config('app.rating_source', '', true);
  perform set_config('app.finishing', 'yes', true);
  update public.tournaments set status = 'finished', finished_at = clock_timestamp() where id = p_id;
  perform set_config('app.finishing', '', true);
end $$;

create function public.reopen_tournament(p_id uuid) returns void
language plpgsql set search_path = '' as $$
declare x record; ended timestamptz;
begin
  if not public.is_editor() then raise exception 'Bu işlem için yetkiniz yok.'; end if;
  select finished_at into ended from public.tournaments where id = p_id and status = 'finished' for update;
  if not found then raise exception 'Turnuva zaten açık.'; end if;
  if exists (select 1 from public.entries e join public.tournaments t on t.id = e.tournament_id
      where t.status = 'finished' and t.finished_at > ended
        and e.player_id in (select player_id from public.entries where tournament_id = p_id)) then
    raise exception 'Bu oyuncular daha sonra başka bir turnuva bitirdi. Önce o turnuvayı yeniden açın.';
  end if;
  perform set_config('app.rating_source', 'reopen:' || p_id, true);
  for x in select * from public.entries where tournament_id = p_id order by player_id loop
    update public.players set rating = x.rating_before, matches = matches - x.played, wins = wins - x.won
      where id = x.player_id and rating = x.rating_after;
    if not found then raise exception 'Bir oyuncunun puanı sonradan elle değiştirilmiş, turnuva yeniden açılamaz.'; end if;
  end loop;
  perform set_config('app.rating_source', '', true);
  update public.entries set rating_before = null, rating_after = null, played = null, won = null where tournament_id = p_id;
  perform set_config('app.finishing', 'yes', true);
  update public.tournaments set status = 'active', finished_at = null where id = p_id;
  perform set_config('app.finishing', '', true);
end $$;

revoke execute on function public.expected_matches(uuid), public.finish_tournament(uuid, jsonb, int, timestamptz), public.reopen_tournament(uuid) from public, anon;
grant execute on function public.expected_matches(uuid), public.finish_tournament(uuid, jsonb, int, timestamptz), public.reopen_tournament(uuid) to authenticated;

-- ---------- Live updates ----------
alter publication supabase_realtime add table public.players, public.tournaments, public.entries, public.scores, public.rating_history;

-- ---------- People who may enter scores (all lowercase, each in its own parentheses) ----------
insert into public.editors (email) values
  ('your-address@example.com');
--  Several people:  ('a@example.com'), ('b@example.com');
