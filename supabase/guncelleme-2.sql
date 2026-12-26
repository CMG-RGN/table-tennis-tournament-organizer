-- 2. güncelleme: tur sırası, set averajı ve ayrı 3.'lük maçı seçimleri
-- Daha önce kurulum.sql çalıştırdıysanız bunu Supabase > SQL Editor'da bir kez çalıştırın.
-- Oyuncular, turnuvalar ve skorlar korunur. Yeni kurulumda gerekmez. Tekrar çalıştırmak zarar vermez.

do $$ begin
  if not exists (select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'tournaments' and column_name = 'third_place_cons') then
    alter table public.tournaments
      add column third_place_cons boolean not null default false,
      add column tie_rule int not null default 2 check (tie_rule in (1, 2));
    update public.tournaments set third_place_cons = third_place where type = 'grup';
    -- Bitmiş veya elemeleri başlamış turnuvalar eski eşitlik kuralında kalır; yoksa oynanmış eşleşmeler değişebilirdi.
    update public.tournaments t set tie_rule = 1 where status = 'bitti'
      or exists (select 1 from public.scores s where s.tournament_id = t.id and s.stage in ('ana', 'teselli'));
  end if;
end $$;

create or replace function public.skor_kontrol() returns trigger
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

create or replace function public.turnuva_kontrol() returns trigger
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

create or replace function public.beklenen_mac(p_id uuid) returns int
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

create or replace function public.turnuva_bitir(p_id uuid, p_sonuc jsonb, p_adet int, p_son timestamptz) returns void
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

revoke execute on function public.beklenen_mac(uuid) from public, anon;
grant execute on function public.beklenen_mac(uuid) to authenticated;
