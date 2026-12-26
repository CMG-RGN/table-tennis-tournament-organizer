-- Masa Tenisi Turnuva Planlayıcı: veritabanı kurulumu
-- Supabase > SQL Editor'a tamamını yapıştırıp bir kez çalıştırın.
-- EN ALTTAKİ e-posta adresini kendi adresinizle değiştirmeyi unutmayın.

-- ---------- Tablolar ----------
create table public.yetkililer (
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
-- Büyük/küçük harf farkı gözetmeden (Türkçe I/ı, İ/i dahil) tek isim
create unique index players_name_key on public.players (lower(translate(btrim(name), 'Iİ', 'ıi')));

create table public.tournaments (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 80),
  type text not null check (type in ('herkes', 'grup')),
  tables int not null check (tables between 1 and 50),
  third_place boolean not null default false,        -- ana tabloda 3.'lük maçı
  status text not null default 'taslak' check (status in ('taslak', 'aktif', 'bitti')),
  created_at timestamptz not null default now(),
  finished_at timestamptz,
  third_place_cons boolean not null default false,   -- teselli tablosunda 3.'lük maçı
  tie_rule int not null default 2 check (tie_rule in (1, 2))  -- 3+ eşitlik: 2 = set averajı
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
  stage text not null check (stage in ('herkes', 'grup', 'ana', 'teselli')),
  round int not null,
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

-- ---------- Yetki: herkes izler, yalnızca yetkililer listesindeki e-postalar değiştirir ----------
create function public.yetkili_mi() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.yetkililer where email = lower(auth.jwt() ->> 'email'));
$$;

alter table public.yetkililer enable row level security;
alter table public.players enable row level security;
alter table public.tournaments enable row level security;
alter table public.entries enable row level security;
alter table public.scores enable row level security;

do $$
declare t text;
begin
  foreach t in array array['players', 'tournaments', 'entries', 'scores'] loop
    execute format('create policy "herkes okur" on public.%I for select to anon, authenticated using (true)', t);
    execute format('create policy "yetkili ekler" on public.%I for insert to authenticated with check ((select public.yetkili_mi()))', t);
    execute format('create policy "yetkili degistirir" on public.%I for update to authenticated using ((select public.yetkili_mi())) with check ((select public.yetkili_mi()))', t);
    execute format('create policy "yetkili siler" on public.%I for delete to authenticated using ((select public.yetkili_mi()))', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to anon, authenticated', t);
    execute format('grant insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;
revoke all on public.yetkililer from anon, authenticated;

-- ---------- Kurallar: ekran ne gösterirse göstersin veritabanı da kontrol eder ----------
create function public.skor_kontrol() returns trigger
language plpgsql set search_path = '' as $$
declare
  r public.scores := case when tg_op = 'DELETE' then old else new end;
  t public.tournaments;
  yanlis int;
begin
  -- Aynı turnuvadaki yazmaları sıraya sokar.
  select * into t from public.tournaments where id = r.tournament_id for update;
  if not found then return old; end if;              -- turnuva komple siliniyor
  if t.status <> 'aktif' then
    raise exception 'Turnuva açık değil, skor değiştirilemez.';
  end if;
  if (t.type = 'herkes') <> (r.stage = 'herkes') then
    raise exception 'Bu maç bu turnuva türüne ait değil.';
  end if;
  if tg_op <> 'DELETE' and r.stage = 'grup' then
    if (select count(distinct group_no) from public.entries where tournament_id = r.tournament_id) < 2 or exists (
      select 1 from public.entries where tournament_id = r.tournament_id group by group_no having count(*) not between 3 and 5) then
      raise exception 'Skor girmeden önce grupları düzeltin: en az 2 grup, her grupta 3–5 oyuncu olmalı.';
    end if;
    if (select count(distinct group_no) from public.entries where tournament_id = r.tournament_id and player_id in (r.p1, r.p2)) <> 1 then
      raise exception 'Ekran güncel değil. Sayfayı yenileyip tekrar deneyin.';
    end if;
  end if;
  if tg_op <> 'DELETE' and r.stage in ('ana', 'teselli') then
    if (select count(*) from public.scores where tournament_id = r.tournament_id and stage = 'grup')
       < (select sum(n * (n - 1) / 2) from (select count(*) n from public.entries where tournament_id = r.tournament_id group by group_no) g) then
      raise exception 'Grup maçları bitmeden eleme skoru girilemez.';
    end if;
    if r.round = 90 and not (case when r.stage = 'ana' then t.third_place else t.third_place_cons end) then
      raise exception 'Bu tabloda 3.’lük maçı kapalı. Sayfayı yenileyip tekrar deneyin.';
    end if;
  end if;
  if r.stage = 'grup' and exists (
    select 1 from public.scores where tournament_id = r.tournament_id and stage in ('ana', 'teselli')) then
    raise exception 'Bu skor değiştirilemez. Eleme maçları başladı.';
  end if;
  if r.stage in ('ana', 'teselli') then
    if r.round <> 90 and exists (
      select 1 from public.scores s where s.tournament_id = r.tournament_id and s.stage = r.stage
        and ((s.round = r.round + 1 and s.slot = r.slot / 2)
          or (s.round = 90 and (s.p1 in (r.p1, r.p2) or s.p2 in (r.p1, r.p2))))) then
      raise exception 'Bu skor değiştirilemez. Bu maçın sonucuna bağlı sonraki maç oynandı.';
    end if;
    -- Oyuncular önceki maçların gerçek galipleri mi? (Eski ekrandan gelen kaydı engeller.)
    if tg_op <> 'DELETE' and r.round between 1 and 89 then
      select count(*) into yanlis from public.scores s
        where s.tournament_id = r.tournament_id and s.stage = r.stage and s.round = r.round - 1 and s.slot / 2 = r.slot
          and (case when s.s1 > s.s2 then s.p1 else s.p2 end) not in (r.p1, r.p2);
      if yanlis > 0 then raise exception 'Ekran güncel değil. Sayfayı yenileyip tekrar deneyin.'; end if;
    end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  new.updated_at := clock_timestamp();
  return new;
end $$;
create trigger skor_kontrol before insert or update or delete on public.scores
  for each row execute function public.skor_kontrol();

create function public.katilimci_kontrol() returns trigger
language plpgsql set search_path = '' as $$
declare tid uuid := case when tg_op = 'DELETE' then old.tournament_id else new.tournament_id end;
begin
  perform 1 from public.tournaments where id = tid for update;
  if not found then return old; end if;
  if tg_op = 'UPDATE' and new.group_no is not distinct from old.group_no and new.player_id = old.player_id then
    return new;                                      -- yalnızca puan alanları değişiyor
  end if;
  if exists (select 1 from public.scores where tournament_id = tid) then
    raise exception 'Skor girildikten sonra gruplar değiştirilemez.';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
create trigger katilimci_kontrol before insert or update or delete on public.entries
  for each row execute function public.katilimci_kontrol();

create function public.turnuva_kontrol() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    if old.status = 'bitti' then raise exception 'Bitmiş turnuva silinemez. Önce yeniden açın.'; end if;
    return old;
  end if;
  if exists (select 1 from public.scores where tournament_id = old.id and round = 90
      and ((stage = 'ana' and new.third_place <> old.third_place) or (stage = 'teselli' and new.third_place_cons <> old.third_place_cons))) then
    raise exception '3.’lük maçı oynandı. Seçimi değiştirmek için önce o skoru silin.';
  end if;
  if (new.type <> old.type or new.tie_rule <> old.tie_rule or (new.tables <> old.tables and old.type = 'grup'))
     and exists (select 1 from public.scores where tournament_id = old.id) then
    raise exception 'Skor girildikten sonra bu ayar değiştirilemez.';
  end if;
  if (old.status = 'bitti') <> (new.status = 'bitti') and current_setting('app.bitir', true) is distinct from 'evet' then
    raise exception 'Turnuva yalnızca bitirme işlemiyle kapatılabilir.';
  end if;
  return new;
end $$;
create trigger turnuva_kontrol before update or delete on public.tournaments
  for each row execute function public.turnuva_kontrol();

-- ---------- Turnuvayı bitir / yeniden aç (puanlar tek işlemde yazılır) ----------
create function public.beklenen_mac(p_id uuid) returns int
language sql stable set search_path = '' as $$
  -- Turnuvadaki toplam maç sayısı: tekli elemede oyuncu sayısı − 1, varsa 3.'lük maçı.
  select case when t.type = 'herkes' then (select count(*) * (count(*) - 1) / 2 from public.entries where tournament_id = p_id)
    else g.mac + (2 * g.grup - 1) + (g.oyuncu - 2 * g.grup - 1)
      + (case when t.third_place then 1 else 0 end)
      + (case when t.third_place_cons and g.oyuncu - 2 * g.grup >= 4 then 1 else 0 end) end::int
  from public.tournaments t, (select count(*) grup, sum(n) oyuncu, sum(n * (n - 1) / 2) mac
    from (select count(*) n from public.entries where tournament_id = p_id group by group_no) x) g
  where t.id = p_id;
$$;

create function public.turnuva_bitir(p_id uuid, p_sonuc jsonb, p_adet int, p_son timestamptz) returns void
language plpgsql set search_path = '' as $$
declare x record; adet int; son timestamptz;
begin
  if not public.yetkili_mi() then raise exception 'Bu işlem için yetkiniz yok.'; end if;
  perform 1 from public.tournaments where id = p_id and status = 'aktif' for update;
  if not found then raise exception 'Turnuva açık değil.'; end if;
  select count(*), max(updated_at) into adet, son from public.scores where tournament_id = p_id;
  if adet = 0 or adet <> p_adet or son <> p_son
     or (select count(*) from public.entries where tournament_id = p_id) <> jsonb_array_length(p_sonuc) then
    raise exception 'Skorlar az önce değişti. Sayfayı yenileyip tekrar deneyin.';
  end if;
  if adet <> public.beklenen_mac(p_id) then
    raise exception 'Bütün maçlar oynanmadan turnuva bitirilemez.';
  end if;
  for x in select * from jsonb_to_recordset(p_sonuc) as j(id uuid, before int, after int, matches int, wins int) order by id loop
    update public.players set rating = x.after, matches = matches + x.matches, wins = wins + x.wins
      where id = x.id and rating = x.before;
    if not found then raise exception 'Oyuncu puanları az önce değişti. Sayfayı yenileyip tekrar deneyin.'; end if;
    update public.entries set rating_before = x.before, rating_after = x.after, played = x.matches, won = x.wins
      where tournament_id = p_id and player_id = x.id;
    if not found then raise exception 'Oyuncu bu turnuvada değil.'; end if;
  end loop;
  perform set_config('app.bitir', 'evet', true);
  update public.tournaments set status = 'bitti', finished_at = clock_timestamp() where id = p_id;
  perform set_config('app.bitir', '', true);
end $$;

create function public.turnuva_yeniden_ac(p_id uuid) returns void
language plpgsql set search_path = '' as $$
declare x record; bitis timestamptz;
begin
  if not public.yetkili_mi() then raise exception 'Bu işlem için yetkiniz yok.'; end if;
  select finished_at into bitis from public.tournaments where id = p_id and status = 'bitti' for update;
  if not found then raise exception 'Turnuva zaten açık.'; end if;
  if exists (select 1 from public.entries e join public.tournaments t on t.id = e.tournament_id
      where t.status = 'bitti' and t.finished_at > bitis
        and e.player_id in (select player_id from public.entries where tournament_id = p_id)) then
    raise exception 'Bu oyuncular daha sonra başka bir turnuva bitirdi. Önce o turnuvayı yeniden açın.';
  end if;
  for x in select * from public.entries where tournament_id = p_id order by player_id loop
    update public.players set rating = x.rating_before, matches = matches - x.played, wins = wins - x.won
      where id = x.player_id and rating = x.rating_after;
    if not found then raise exception 'Bir oyuncunun puanı sonradan elle değiştirilmiş, turnuva yeniden açılamaz.'; end if;
  end loop;
  update public.entries set rating_before = null, rating_after = null, played = null, won = null where tournament_id = p_id;
  perform set_config('app.bitir', 'evet', true);
  update public.tournaments set status = 'aktif', finished_at = null where id = p_id;
  perform set_config('app.bitir', '', true);
end $$;

revoke execute on function public.beklenen_mac(uuid), public.turnuva_bitir(uuid, jsonb, int, timestamptz), public.turnuva_yeniden_ac(uuid) from public, anon;
grant execute on function public.beklenen_mac(uuid), public.turnuva_bitir(uuid, jsonb, int, timestamptz), public.turnuva_yeniden_ac(uuid) to authenticated;
grant execute on function public.yetkili_mi() to anon, authenticated;

-- ---------- Canlı güncelleme ----------
alter publication supabase_realtime add table public.players, public.tournaments, public.entries, public.scores;

-- ---------- Skor girebilecek kişiler (hepsi küçük harf) ----------
-- Yeni kişi eklemek için bu satırı yeni adresle tekrar çalıştırın.
insert into public.yetkililer (email) values
  ('sizin-adresiniz@example.com');
--  Birden fazla kişi için her adres ayrı parantezde:  ('a@example.com'), ('b@example.com');
