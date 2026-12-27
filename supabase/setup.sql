-- Table tennis tournament planner: database setup for a NEW Supabase project.
-- Paste the whole file into Supabase > SQL Editor and run it once.
-- Replace the e-mail address at the BOTTOM with your own first.
-- Already have a database from an earlier version? Run update.sql instead.
-- Error messages are in Turkish on purpose: the website shows them to its users.

-- ---------- Tables ----------
-- People who may change data. Everyone else can only watch.
-- admin: everything. scorekeeper: everything except changing player ratings by hand and deleting history.
create table public.editors (
  email text primary key check (email = lower(btrim(email))),
  role text not null default 'scorekeeper' constraint editors_role_check check (role in ('admin', 'scorekeeper'))
);

create table public.players (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 2 and 60),
  rating int not null constraint players_rating_check check (rating between -1000 and 6000),  -- hand-entered values: see check_player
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
    constraint tournaments_played_on_check check (played_on between '2000-01-01' and '2100-12-31'),
  rated boolean not null default true,               -- false: ended early and its ratings were taken back
  ended_early boolean not null default false
);

create table public.entries (
  tournament_id uuid not null references public.tournaments on delete cascade,
  player_id uuid not null references public.players on delete restrict,
  rating_seed int not null,                          -- rating when the tournament was created; keeps seeds and groups fixed
  group_no int check (group_no >= 0),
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
  created_at timestamptz not null default clock_timestamp(),  -- order in which matches ended; decides which table becomes free
  primary key (tournament_id, match_key),
  foreign key (tournament_id, p1) references public.entries (tournament_id, player_id),
  foreign key (tournament_id, p2) references public.entries (tournament_id, player_id),
  check (p1 <> p2),
  check (greatest(s1, s2) = 3 and least(s1, s2) between 0 and 2)
);

-- Every change of every rating. A player's rating is always the sum of these rows.
-- Written only by the functions below. 'tournament' rows come from versions that rated a whole tournament at once.
create table public.rating_history (
  id bigint generated always as identity primary key,
  player_id uuid not null references public.players on delete cascade,
  tournament_id uuid references public.tournaments on delete cascade,
  kind text not null constraint rating_history_kind_check check (kind in ('start', 'manual', 'match', 'tournament')),
  change int not null,
  on_date date not null,
  match_key text,
  opponent_id uuid references public.players on delete cascade,
  won boolean,
  constraint rating_history_source_check check ((kind in ('match', 'tournament')) = (tournament_id is not null) and (kind = 'match') = (match_key is not null)),
  constraint rating_history_match_key unique (player_id, tournament_id, match_key)
);
create index rating_history_tournament on public.rating_history (tournament_id, match_key);
create index on public.rating_history (player_id, id);

-- ---------- Access: everyone reads, only addresses in "editors" can write ----------
create function public.is_editor() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.editors where email = lower(auth.jwt() ->> 'email'));
$$;
create function public.my_role() returns text
language sql stable security definer set search_path = '' as $$
  select role from public.editors where email = lower(auth.jwt() ->> 'email');
$$;
grant execute on function public.is_editor(), public.my_role() to anon, authenticated;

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
declare finishing boolean := coalesce(current_setting('app.finishing', true), '') = 'yes';
begin
  if tg_op = 'DELETE' then
    if old.status = 'finished' and coalesce(current_setting('app.deleting_history', true), '') <> 'yes' then
      raise exception 'Bitmiş turnuva silinemez. Önce yeniden açın.';
    end if;
    return old;
  end if;
  if tg_op = 'INSERT' then
    if new.status = 'finished' then raise exception 'Turnuva yalnızca bitirme işlemiyle kapatılabilir.'; end if;
    new.rated := true;
    new.ended_early := false;
    return new;
  end if;
  if exists (select 1 from public.scores where tournament_id = old.id and round = 90
      and ((stage = 'main' and new.third_place <> old.third_place) or (stage = 'consolation' and new.third_place_cons <> old.third_place_cons))) then
    raise exception '3.’lük maçı oynandı. Seçimi değiştirmek için önce o skoru silin.';
  end if;
  if (new.type <> old.type or new.tie_rule <> old.tie_rule or (new.tables <> old.tables and old.type = 'groups'))
     and exists (select 1 from public.scores where tournament_id = old.id) then
    raise exception 'Skor girildikten sonra bu ayar değiştirilemez.';
  end if;
  if new.status = 'finished' and new.played_on <> old.played_on and new.played_on > (now() at time zone 'Europe/Istanbul')::date then
    raise exception 'Bitmiş bir turnuvanın tarihi ileri bir gün olamaz.';
  end if;
  if ((old.status = 'finished') <> (new.status = 'finished') or new.rated <> old.rated or new.ended_early <> old.ended_early) and not finishing then
    raise exception 'Turnuva yalnızca bitirme işlemiyle kapatılabilir.';
  end if;
  return new;
end $$;
create trigger check_tournament before insert or update or delete on public.tournaments
  for each row execute function public.check_tournament();

-- Keeps the rating chart in step when the date of a tournament is corrected.
create function public.sync_history_date() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.rating_history set on_date = new.played_on where tournament_id = new.id;
  return null;
end $$;
create trigger sync_history_date after update of played_on on public.tournaments
  for each row when (new.played_on <> old.played_on) execute function public.sync_history_date();

-- ---------- Ratings ----------
-- While the functions below change ratings, app.rating_source is 'system'. Otherwise a change was made by hand.
create function public.check_player() returns trigger
language plpgsql set search_path = '' as $$
begin
  -- Without an e-mail the change comes from the Supabase dashboard, not from the website.
  if coalesce(current_setting('app.rating_source', true), '') = 'system' or auth.jwt() ->> 'email' is null then return new; end if;
  if tg_op = 'INSERT' then
    new.matches := 0;
    new.wins := 0;
    if new.rating <> 1200 and public.my_role() is distinct from 'admin' then
      raise exception 'Başlangıç puanını yalnızca yöneticiler değiştirebilir.';
    end if;
  else
    if new.matches <> old.matches or new.wins <> old.wins then
      raise exception 'Maç sayıları elle değiştirilemez.';
    end if;
    if new.rating <> old.rating and public.my_role() is distinct from 'admin' then
      raise exception 'Puanları yalnızca yöneticiler değiştirebilir.';
    end if;
  end if;
  if (tg_op = 'INSERT' or new.rating <> old.rating) and new.rating not between 100 and 3000 then
    raise exception 'Puan 100 ile 3000 arasında olmalı.';
  end if;
  return new;
end $$;
create trigger check_player before insert or update on public.players
  for each row execute function public.check_player();

create function public.record_rating() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  today date := (now() at time zone 'Europe/Istanbul')::date;
  latest public.rating_history;
begin
  if tg_op = 'INSERT' then
    insert into public.rating_history (player_id, kind, change, on_date) values (new.id, 'start', new.rating, today);
  elsif new.rating <> old.rating and coalesce(current_setting('app.rating_source', true), '') <> 'system' then
    -- Correcting a value typed earlier the same day replaces it instead of adding a point.
    select * into latest from public.rating_history where player_id = new.id order by id desc limit 1;
    if latest.kind in ('start', 'manual') and latest.on_date = today then
      update public.rating_history set change = change + new.rating - old.rating where id = latest.id;
    else
      insert into public.rating_history (player_id, kind, change, on_date) values (new.id, 'manual', new.rating - old.rating, today);
    end if;
  end if;
  return null;
end $$;
create trigger record_rating after insert or update of rating on public.players
  for each row execute function public.record_rating();

-- USATT exchange chart: points the winner takes from the loser.
create function public.rating_points(winner int, loser int) returns int
language sql immutable set search_path = '' as $$
  select case
    when d <= 12 then 8
    when d <= 37 then case when fav then 7 else 10 end
    when d <= 62 then case when fav then 6 else 13 end
    when d <= 87 then case when fav then 5 else 16 end
    when d <= 112 then case when fav then 4 else 20 end
    when d <= 137 then case when fav then 3 else 25 end
    when d <= 162 then case when fav then 2 else 30 end
    when d <= 187 then case when fav then 2 else 35 end
    when d <= 212 then case when fav then 1 else 40 end
    when d <= 237 then case when fav then 1 else 45 end
    else case when fav then 0 else 50 end
  end from (select abs(winner - loser) d, winner > loser fav) x;
$$;

-- Brings ratings in line with one score: takes back what the match gave before, then applies its current result.
create function public.sync_match(p_tournament uuid, p_key text) returns void
language plpgsql security definer set search_path = '' as $$
declare s public.scores; w uuid; l uuid; rw int; rl int; gain int; loss int; day date;
begin
  select * into s from public.scores where tournament_id = p_tournament and match_key = p_key;
  if found then
    w := case when s.s1 > s.s2 then s.p1 else s.p2 end;
    l := case when s.s1 > s.s2 then s.p2 else s.p1 end;
  end if;
  -- Always in the same order, so two scorekeepers can never block each other.
  perform 1 from public.players where id in (w, l) or id in (
    select player_id from public.rating_history where tournament_id = p_tournament and match_key = p_key) order by id for update;
  perform set_config('app.rating_source', 'system', true);
  update public.players p set rating = p.rating - h.change, matches = p.matches - 1, wins = p.wins - h.won::int
    from public.rating_history h where h.tournament_id = p_tournament and h.match_key = p_key and h.player_id = p.id;
  if w is null then
    delete from public.rating_history where tournament_id = p_tournament and match_key = p_key;
  else
    delete from public.rating_history where tournament_id = p_tournament and match_key = p_key and player_id not in (w, l);
    select rating into rw from public.players where id = w;
    select rating into rl from public.players where id = l;
    select played_on into day from public.tournaments where id = p_tournament;
    gain := public.rating_points(rw, rl);
    loss := case when rl < 100 then least(gain, 3) else gain end;   -- USATT rule for very low ratings
    update public.players set rating = rating + gain, matches = matches + 1, wins = wins + 1 where id = w;
    update public.players set rating = rating - loss, matches = matches + 1 where id = l;
    insert into public.rating_history (player_id, tournament_id, kind, change, on_date, match_key, opponent_id, won)
      values (w, p_tournament, 'match', gain, day, p_key, l, true), (l, p_tournament, 'match', -loss, day, p_key, w, false)
      on conflict (player_id, tournament_id, match_key) do update set change = excluded.change, opponent_id = excluded.opponent_id, won = excluded.won;
  end if;
  perform set_config('app.rating_source', '', true);
end $$;

create function public.rate_match() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- A corrected set score with the same winner does not change ratings.
  if tg_op = 'UPDATE' and new.p1 = old.p1 and new.p2 = old.p2 and (new.s1 > new.s2) = (old.s1 > old.s2) then return null; end if;
  if tg_op = 'DELETE' then
    perform public.sync_match(old.tournament_id, old.match_key);
  else
    perform public.sync_match(new.tournament_id, new.match_key);
  end if;
  return null;
end $$;
create trigger rate_match after insert or update or delete on public.scores
  for each row execute function public.rate_match();

-- Takes back everything the matches of a tournament gave.
create function public.take_back_ratings(p_tournament uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.players where id in (select player_id from public.rating_history where tournament_id = p_tournament) order by id for update;
  perform set_config('app.rating_source', 'system', true);
  update public.players p set rating = p.rating - h.change, matches = p.matches - h.matches, wins = p.wins - h.wins
    from (select player_id, sum(change)::int change, count(*)::int matches, count(*) filter (where won)::int wins
      from public.rating_history where tournament_id = p_tournament and kind = 'match' group by player_id) h where h.player_id = p.id;
  delete from public.rating_history where tournament_id = p_tournament;
  perform set_config('app.rating_source', '', true);
end $$;

-- Deleting an unfinished tournament takes back its ratings.
create function public.undo_ratings() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.take_back_ratings(old.id);
  return old;
end $$;
create trigger undo_ratings before delete on public.tournaments
  for each row execute function public.undo_ratings();

-- ---------- Finish / reopen a tournament (locks and unlocks its scores) ----------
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

create function public.finish_tournament(p_id uuid, p_count int, p_latest timestamptz, p_keep boolean default null) returns void
language plpgsql security definer set search_path = '' as $$
-- p_keep is needed only when matches are missing: true keeps the ratings of the played matches, false takes them back.
declare t public.tournaments; total int; latest timestamptz; early boolean;
begin
  if not public.is_editor() then raise exception 'Bu işlem için yetkiniz yok.'; end if;
  select * into t from public.tournaments where id = p_id and status = 'active' for update;
  if not found then raise exception 'Turnuva açık değil.'; end if;
  if t.played_on > (now() at time zone 'Europe/Istanbul')::date then
    raise exception 'Turnuva tarihi ileri bir gün. Bitirmeden önce tarihi düzeltin.';
  end if;
  select count(*), max(updated_at) into total, latest from public.scores where tournament_id = p_id;
  if total <> p_count or latest is distinct from p_latest then
    raise exception 'Skorlar az önce değişti. Sayfayı yenileyip tekrar deneyin.';
  end if;
  if total = 0 then raise exception 'Hiç maç oynanmadı. Bu turnuvayı bitirmek yerine silebilirsiniz.'; end if;
  early := total <> public.expected_matches(p_id);
  if early and p_keep is null then
    raise exception 'Bütün maçlar oynanmadı. Erken bitirmek için puanların kalıp kalmayacağını seçin.';
  end if;
  if not coalesce(p_keep, true) then perform public.take_back_ratings(p_id); end if;
  perform set_config('app.finishing', 'yes', true);
  update public.tournaments set status = 'finished', finished_at = clock_timestamp(), ended_early = early, rated = coalesce(p_keep, true) where id = p_id;
  perform set_config('app.finishing', '', true);
end $$;

create function public.reopen_tournament(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare s record; was_rated boolean;
begin
  if not public.is_editor() then raise exception 'Bu işlem için yetkiniz yok.'; end if;
  select rated into was_rated from public.tournaments where id = p_id and status = 'finished' for update;
  if not found then raise exception 'Turnuva zaten açık.'; end if;
  -- Without its history a changed score could not take back what it gave.
  if was_rated and exists (
    select 1 from public.scores c cross join lateral (values (c.p1), (c.p2)) x(player) where c.tournament_id = p_id and not exists (
      select 1 from public.rating_history h where h.tournament_id = p_id and h.player_id = x.player and (h.kind = 'tournament' or h.match_key = c.match_key))) then
    raise exception 'Bu turnuvanın puan geçmişi silindiği için yeniden açılamaz.';
  end if;
  -- A tournament from an older version was rated as a whole: replace that with one change per match.
  if exists (select 1 from public.rating_history where tournament_id = p_id and kind = 'tournament') then
    perform set_config('app.rating_source', 'system', true);
    update public.players p set rating = p.rating - h.change,
        matches = p.matches - (select count(*) from public.scores where tournament_id = p_id and p.id in (p1, p2)),
        wins = p.wins - (select count(*) from public.scores where tournament_id = p_id and p.id = case when s1 > s2 then p1 else p2 end)
      from public.rating_history h where h.tournament_id = p_id and h.kind = 'tournament' and h.player_id = p.id;
    delete from public.rating_history where tournament_id = p_id and kind = 'tournament';
    perform set_config('app.rating_source', '', true);
    was_rated := false;
  end if;
  -- Rate the played matches if they are not rated now (see above, or ended early without ratings).
  if not was_rated then
    for s in select match_key from public.scores where tournament_id = p_id order by created_at, match_key loop
      perform public.sync_match(p_id, s.match_key);
    end loop;
  end if;
  perform set_config('app.finishing', 'yes', true);
  update public.tournaments set status = 'active', finished_at = null, rated = true, ended_early = false where id = p_id;
  perform set_config('app.finishing', '', true);
end $$;

-- ---------- Delete history (admins only) ----------
-- Current ratings never change: whatever is deleted is added to the player's 'start' row.
-- Matches of deleted rows also leave the match and win counts.
create function public.fold_history(p_players uuid[], p_tournaments uuid[], p_before date) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.players where id = any(p_players) order by id for update;
  perform set_config('app.rating_source', 'system', true);
  with gone as (
    delete from public.rating_history where player_id = any(p_players) and kind <> 'start'
      and case when tournament_id is null then on_date < p_before else tournament_id = any(p_tournaments) end
      returning player_id, tournament_id, kind, change, won
  ), sums as (
    select g.player_id, sum(g.change)::int change,
      sum(case g.kind when 'match' then 1 when 'tournament' then
        (select count(*) from public.scores s where s.tournament_id = g.tournament_id and g.player_id in (s.p1, s.p2)) else 0 end)::int matches,
      sum(case g.kind when 'match' then g.won::int when 'tournament' then
        (select count(*) from public.scores s where s.tournament_id = g.tournament_id and g.player_id = case when s.s1 > s.s2 then s.p1 else s.p2 end) else 0 end)::int wins
    from gone g group by g.player_id
  ), counts as (
    update public.players p set matches = p.matches - sums.matches, wins = p.wins - sums.wins from sums where p.id = sums.player_id
  )
  update public.rating_history h set change = h.change + sums.change from sums where h.player_id = sums.player_id and h.kind = 'start';
  update public.rating_history set on_date = least(p_before, (now() at time zone 'Europe/Istanbul')::date)
    where player_id = any(p_players) and kind = 'start' and on_date < p_before;
  perform set_config('app.rating_source', '', true);
end $$;

-- Locks the finished tournaments before a date and returns them. Tournaments still open are never touched.
create function public.lock_past(p_before date) returns uuid[]
language plpgsql security definer set search_path = '' as $$
declare ids uuid[];
begin
  if public.my_role() is distinct from 'admin' then raise exception 'Geçmişi yalnızca yöneticiler silebilir.'; end if;
  if p_before is null then raise exception 'Bir tarih seçin.'; end if;
  if p_before > (now() at time zone 'Europe/Istanbul')::date + 1 then raise exception 'En geç yarının tarihi seçilebilir.'; end if;
  select coalesce(array_agg(id), '{}') into ids from (
    select id from public.tournaments where status = 'finished' and played_on < p_before order by id for update) t;
  return ids;
end $$;

-- One player: rating history before the date. Tournaments and scores stay.
create function public.delete_player_history(p_player uuid, p_before date) returns void
language plpgsql security definer set search_path = '' as $$
declare past uuid[] := public.lock_past(p_before);
begin
  if not exists (select 1 from public.players where id = p_player) then raise exception 'Oyuncu bulunamadı.'; end if;
  perform public.fold_history(array[p_player], past, p_before);
end $$;

-- Everyone: rating history before the date and the finished tournaments before it, with their scores.
create function public.delete_all_history(p_before date) returns void
language plpgsql security definer set search_path = '' as $$
declare past uuid[] := public.lock_past(p_before);
begin
  perform public.fold_history(array(select id from public.players), past, p_before);
  perform set_config('app.deleting_history', 'yes', true);
  delete from public.tournaments where id = any(past);
  perform set_config('app.deleting_history', '', true);
end $$;

revoke execute on function public.sync_match(uuid, text), public.take_back_ratings(uuid), public.fold_history(uuid[], uuid[], date), public.lock_past(date) from public, anon, authenticated;
revoke execute on function public.expected_matches(uuid), public.finish_tournament(uuid, int, timestamptz, boolean), public.reopen_tournament(uuid),
  public.delete_player_history(uuid, date), public.delete_all_history(date) from public, anon;
grant execute on function public.expected_matches(uuid), public.finish_tournament(uuid, int, timestamptz, boolean), public.reopen_tournament(uuid),
  public.delete_player_history(uuid, date), public.delete_all_history(date) to authenticated;

-- ---------- Live updates ----------
alter publication supabase_realtime add table public.players, public.tournaments, public.entries, public.scores, public.rating_history;

-- ---------- People who may change data (all lowercase, each in its own parentheses) ----------
-- 'admin' can do everything. 'scorekeeper' can do everything except change player ratings by hand and delete history.
insert into public.editors (email, role) values
  ('your-address@example.com', 'admin');
--  Several people:  ('a@example.com', 'admin'), ('b@example.com', 'scorekeeper');
