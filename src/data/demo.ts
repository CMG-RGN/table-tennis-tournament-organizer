import type { Entry, Player, Score, Tournament } from '../lib/types';
import type { Store } from './store';

/** Supabase bağlanmadan denemek için: her şey bu tarayıcının deposunda durur. */
interface Data { players: Player[]; tournaments: Tournament[]; entries: Entry[]; scores: Score[] }
const KEY = 'masa-tenisi-deneme';
const names: [string, number][] = [['Kerem Doğan', 1810], ['Ece Polat', 1765], ['Emre Yılmaz', 1740], ['Mert Şahin', 1702], ['Zeynep Arslan', 1655], ['Selin Kaya', 1610], ['Barış Güneş', 1574], ['Elif Koç', 1530], ['Hakan Yıldız', 1512], ['Onur Kılıç', 1488], ['Tolga Acar', 1450], ['Burak Demir', 1406], ['Can Öztürk', 1362], ['Derya Şen', 1340], ['Deniz Aydın', 1295], ['Ayşe Çelik', 1220]];

export function demoStore(): Store {
  const uid = () => 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
  const load = (): Data => {
    try { const d = JSON.parse(localStorage.getItem(KEY) ?? '') as Data; if (d.players) { d.tournaments.forEach((t) => { t.third_place_cons ??= t.third_place; t.tie_rule ??= 2; }); return d; } } catch { /* ilk açılış */ }
    return { players: names.map(([name, rating], i) => ({ id: 'ornek' + i, name, rating, matches: 0, wins: 0 })), tournaments: [], entries: [], scores: [] };
  };
  const subs = new Set<() => void>();
  const save = (f: (d: Data) => void) => { const d = load(); f(d); localStorage.setItem(KEY, JSON.stringify(d)); subs.forEach((s) => s()); };
  const low = (s: string) => s.trim().toLocaleLowerCase('tr');
  const unique = (d: Data, name: string, id?: string) => { if (d.players.some((p) => p.id !== id && low(p.name) === low(name))) throw new Error('Bu isim zaten kayıtlı. Ayırt edici bir isim yazın.'); };
  const blank = { rating_before: null, rating_after: null };
  return {
    demo: true,
    players: async () => load().players.sort((a, b) => b.rating - a.rating),
    async addPlayer(name, rating) { const p = { id: uid(), name: name.trim(), rating, matches: 0, wins: 0 }; save((d) => { unique(d, name); d.players.push(p); }); return p; },
    async updatePlayer(id, patch) { save((d) => { unique(d, patch.name, id); Object.assign(d.players.find((p) => p.id === id)!, patch); }); },
    async deletePlayer(id) { save((d) => { if (d.entries.some((e) => e.player_id === id)) throw new Error('Turnuvaya katılmış bir oyuncu silinemez.'); d.players = d.players.filter((p) => p.id !== id); }); },
    tournaments: async () => load().tournaments.sort((a, b) => b.created_at.localeCompare(a.created_at)),
    async bundle(id) {
      const d = load(), tournament = d.tournaments.find((t) => t.id === id);
      return tournament ? { tournament, players: d.players, entries: d.entries.filter((e) => e.tournament_id === id), scores: d.scores.filter((s) => s.tournament_id === id) } : null;
    },
    async createTournament(t, entries) {
      const id = uid();
      save((d) => { d.tournaments.push({ ...t, id, tie_rule: 2, created_at: new Date().toISOString(), finished_at: null }); d.entries.push(...entries.map((e) => ({ ...e, ...blank, tournament_id: id }))); });
      return id;
    },
    async updateTournament(id, patch) { save((d) => { Object.assign(d.tournaments.find((t) => t.id === id)!, patch); }); },
    async deleteTournament(id) { save((d) => { d.tournaments = d.tournaments.filter((t) => t.id !== id); d.entries = d.entries.filter((e) => e.tournament_id !== id); d.scores = d.scores.filter((s) => s.tournament_id !== id); }); },
    async putEntries(id, list) { save((d) => { list.forEach((e) => { const x = d.entries.find((q) => q.tournament_id === id && q.player_id === e.player_id); x ? Object.assign(x, e) : d.entries.push({ ...e, ...blank, tournament_id: id }); }); }); },
    async removeEntry(id, p) { save((d) => { d.entries = d.entries.filter((e) => !(e.tournament_id === id && e.player_id === p)); }); },
    async saveScores(list) { save((d) => { list.forEach((s) => { d.scores = [...d.scores.filter((x) => !(x.tournament_id === s.tournament_id && x.match_key === s.match_key)), s]; }); }); },
    async deleteScore(id, k) { save((d) => { d.scores = d.scores.filter((x) => !(x.tournament_id === id && x.match_key === k)); }); },
    async finish(id, result) {
      save((d) => {
        result.forEach((r) => {
          const p = d.players.find((q) => q.id === r.id)!; p.rating = r.after; p.matches += r.matches; p.wins += r.wins;
          Object.assign(d.entries.find((e) => e.tournament_id === id && e.player_id === r.id)!, { rating_before: r.before, rating_after: r.after, played: r.matches, won: r.wins });
        });
        Object.assign(d.tournaments.find((t) => t.id === id)!, { status: 'bitti', finished_at: new Date().toISOString() });
      });
    },
    async reopen(id) {
      save((d) => {
        const mine = d.entries.filter((e) => e.tournament_id === id) as (Entry & { played: number; won: number })[];
        if (mine.some((e) => d.players.find((p) => p.id === e.player_id)!.rating !== e.rating_after)) throw new Error('Bu oyuncuların puanı sonradan değişti, turnuva yeniden açılamaz.');
        mine.forEach((e) => { const p = d.players.find((q) => q.id === e.player_id)!; p.rating = e.rating_before!; p.matches -= e.played; p.wins -= e.won; Object.assign(e, blank); });
        Object.assign(d.tournaments.find((t) => t.id === id)!, { status: 'aktif', finished_at: null });
      });
    },
    subscribe(cb) { subs.add(cb); window.addEventListener('storage', cb); return () => { subs.delete(cb); window.removeEventListener('storage', cb); }; },
    onUser(cb) { cb({ email: 'deneme', editor: true }); return () => {}; },
    async signIn() {}, async signOut() {},
  };
}
