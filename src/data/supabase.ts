import { createClient } from '@supabase/supabase-js';
import { START_RATING } from '../lib/rating';
import type { Player, RatingChange, Score, Tournament, Entry } from '../lib/types';
import type { Store } from './store';

type Err = { code?: string; message: string } | null;
function check(error: Err) {
  if (!error) return;
  if (error.code === '23505') throw new Error('Bu isim zaten kayıtlı. Ayırt edici bir isim yazın.');
  if (error.code === '23503') throw new Error('Turnuvaya katılmış bir oyuncu silinemez.');
  if (error.code === '42501') throw new Error('Bu işlem için yetkiniz yok. Yetkili bir e-postayla giriş yapın.');
  if (error.code === 'PGRST204' || error.code === 'PGRST202' || error.code === 'PGRST205' || error.code === '42P01' || error.code === '42703') throw new Error('Veritabanı bu sürüm için güncel değil. supabase/update.sql dosyasını Supabase SQL Editor’da çalıştırın.');
  if (/failed to fetch|network|load failed/i.test(error.message)) throw new Error('Sunucuya ulaşılamadı. İnternet bağlantınızı kontrol edin.');
  throw new Error(error.message);
}
/** RLS can ignore an update without an error; no returned row means no permission. */
function touched(r: { data: unknown[] | null; error: Err }) {
  check(r.error);
  if (!r.data?.length) throw new Error('Değişiklik kaydedilmedi. Yetkiniz olmayabilir veya kayıt silinmiş olabilir.');
  notify();
}
/** This tab's own saves show up without waiting for the live connection. */
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((f) => f());

export function supabaseStore(url: string, key: string): Store {
  const db = createClient(url, key);
  /** The API returns at most 1000 rows per request, so this reads page by page. */
  async function all<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown; error: Err }>): Promise<T[]> {
    const out: T[] = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await page(from, from + 999);
      check(error);
      const rows = (data ?? []) as T[];
      out.push(...rows);
      if (rows.length < 1000) return out;
    }
  }
  const players = () => all<Player>((a, b) => db.from('players').select('id,name,rating,matches,wins').order('rating', { ascending: false }).order('id').range(a, b));

  return {
    demo: false,
    players,
    async addPlayer(name, rating = START_RATING) {
      const { data, error } = await db.from('players').insert({ name: name.trim(), rating }).select('id,name,rating,matches,wins').single();
      check(error); notify(); return data as Player;
    },
    async updatePlayer(id, patch) { touched(await db.from('players').update(patch).eq('id', id).select('id')); },
    async deletePlayer(id) { touched(await db.from('players').delete().eq('id', id).select('id')); },
    history: (id) => all<RatingChange>((a, b) => db.from('rating_history').select('*').eq('player_id', id).order('id').range(a, b)),
    tournaments: () => all<Tournament>((a, b) => db.from('tournaments').select('*').order('played_on', { ascending: false }).order('created_at', { ascending: false }).order('id').range(a, b)),
    async bundle(id) {
      const { data, error } = await db.from('tournaments').select('*').eq('id', id).maybeSingle();
      if (error?.code === '22P02') return null; // malformed link
      check(error);
      if (!data) return null;
      const [entries, scores, ps, ratings] = await Promise.all([
        all<Entry>((a, b) => db.from('entries').select('*').eq('tournament_id', id).order('player_id').range(a, b)),
        all<Score>((a, b) => db.from('scores').select('*').eq('tournament_id', id).order('match_key').range(a, b)),
        players(),
        all<RatingChange>((a, b) => db.from('rating_history').select('*').eq('tournament_id', id).order('id').range(a, b)),
      ]);
      return { tournament: data as Tournament, entries, scores, players: ps, ratings };
    },
    async createTournament(t, entries) {
      const { data, error } = await db.from('tournaments').insert(t).select('id').single();
      check(error);
      const id = (data as { id: string }).id;
      const r = await db.from('entries').insert(entries.map((e) => ({ ...e, tournament_id: id })));
      if (r.error) { await db.from('tournaments').delete().eq('id', id); check(r.error); }
      return id;
    },
    async updateTournament(id, patch) { touched(await db.from('tournaments').update(patch).eq('id', id).select('id')); },
    async deleteTournament(id) { touched(await db.from('tournaments').delete().eq('id', id).select('id')); },
    async putEntries(id, entries) { touched(await db.from('entries').upsert(entries.map((e) => ({ ...e, tournament_id: id })), { onConflict: 'tournament_id,player_id' }).select('player_id')); },
    async removeEntry(id, player) { touched(await db.from('entries').delete().eq('tournament_id', id).eq('player_id', player).select('player_id')); },
    async saveScores(s) { touched(await db.from('scores').upsert(s, { onConflict: 'tournament_id,match_key' }).select('match_key')); },
    async deleteScore(id, k) { touched(await db.from('scores').delete().eq('tournament_id', id).eq('match_key', k).select('match_key')); },
    async finish(id, scores, keep) {
      const latest = scores.map((s) => s.updated_at!).sort((a, b) => Date.parse(a) - Date.parse(b) || (a < b ? -1 : 1)).at(-1);
      check((await db.rpc('finish_tournament', { p_id: id, p_count: scores.length, p_latest: latest, p_keep: keep ?? null })).error); notify();
    },
    async reopen(id) { check((await db.rpc('reopen_tournament', { p_id: id })).error); notify(); },
    async deletePlayerHistory(player, before) { check((await db.rpc('delete_player_history', { p_player: player, p_before: before })).error); notify(); },
    async deleteAllHistory(before) { check((await db.rpc('delete_all_history', { p_before: before })).error); notify(); },
    subscribe(cb) {
      let live = false;
      listeners.add(cb);
      const ch = db.channel('changes-' + Math.random().toString(36).slice(2))
        .on('postgres_changes', { event: '*', schema: 'public' }, cb)
        .subscribe((s) => { const now = s === 'SUBSCRIBED'; if (now && !live) cb(); live = now; });
      // Without a live connection, check every 15 seconds.
      const poll = window.setInterval(() => { if (!live && !document.hidden) cb(); }, 15000);
      return () => { listeners.delete(cb); clearInterval(poll); void db.removeChannel(ch); };
    },
    onUser(cb) {
      let alive = true;
      const read = async (email?: string) => {
        if (!email) return cb(null);
        const { data } = await db.rpc('my_role');
        if (alive) cb({ email, editor: !!data, admin: data === 'admin' });
      };
      // Awaiting inside this event can deadlock the client, so it is deferred.
      const { data } = db.auth.onAuthStateChange((_e, s) => { setTimeout(() => { if (alive) void read(s?.user.email); }, 0); });
      return () => { alive = false; data.subscription.unsubscribe(); };
    },
    async signIn(email, password) {
      const { error } = await db.auth.signInWithPassword({ email: email.trim(), password });
      if (error?.code === 'invalid_credentials') throw new Error('E-posta veya şifre hatalı.');
      check(error);
    },
    async signOut() { check((await db.auth.signOut()).error); },
  };
}
