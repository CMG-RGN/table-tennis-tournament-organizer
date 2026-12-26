import type { Entry, Player, RatingPoint, Score, Tournament } from '../lib/types';
import { today } from '../lib/dates';
import type { Store } from './store';

/** For trying the site without Supabase: everything lives in this browser's storage. */
interface Data { players: Player[]; tournaments: Tournament[]; entries: Entry[]; scores: Score[]; history: RatingPoint[] }
const KEY = 'table-tennis-demo-v3';
const names: [string, number][] = [['Kerem Doğan', 1810], ['Ece Polat', 1765], ['Emre Yılmaz', 1740], ['Mert Şahin', 1702], ['Zeynep Arslan', 1655], ['Selin Kaya', 1610], ['Barış Güneş', 1574], ['Elif Koç', 1530], ['Hakan Yıldız', 1512], ['Onur Kılıç', 1488], ['Tolga Acar', 1450], ['Burak Demir', 1406], ['Can Öztürk', 1362], ['Derya Şen', 1340], ['Deniz Aydın', 1295], ['Ayşe Çelik', 1220]];

export function demoStore(): Store {
  const record = (d: Data, p: Player, kind: RatingPoint['kind'], t?: Tournament) => {
    d.history.push({ id: (d.history.at(-1)?.id ?? 0) + 1, player_id: p.id, tournament_id: t?.id ?? null, kind, rating: p.rating, on_date: t?.played_on ?? today() });
  };
  const uid = () => 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
  const load = (): Data => {
    try { const d = JSON.parse(localStorage.getItem(KEY) ?? '') as Data; if (d.players) return d; } catch { /* first visit */ }
    const d: Data = { players: names.map(([name, rating], i) => ({ id: 'sample' + i, name, rating, matches: 0, wins: 0 })), tournaments: [], entries: [], scores: [], history: [] };
    d.players.forEach((p) => record(d, p, 'start'));
    return d;
  };
  const subs = new Set<() => void>();
  const save = (f: (d: Data) => void) => { const d = load(); f(d); localStorage.setItem(KEY, JSON.stringify(d)); subs.forEach((s) => s()); };
  const low = (s: string) => s.trim().toLocaleLowerCase('tr');
  const unique = (d: Data, name: string, id?: string) => { if (d.players.some((p) => p.id !== id && low(p.name) === low(name))) throw new Error('Bu isim zaten kayıtlı. Ayırt edici bir isim yazın.'); };
  const blank = { rating_before: null, rating_after: null };
  return {
    demo: true,
    players: async () => load().players.sort((a, b) => b.rating - a.rating),
    async addPlayer(name, rating) { const p = { id: uid(), name: name.trim(), rating, matches: 0, wins: 0 }; save((d) => { unique(d, name); d.players.push(p); record(d, p, 'start'); }); return p; },
    async updatePlayer(id, patch) { save((d) => { unique(d, patch.name, id); const p = d.players.find((q) => q.id === id)!, old = p.rating; Object.assign(p, patch); if (p.rating !== old) record(d, p, 'manual'); }); },
    async deletePlayer(id) { save((d) => { if (d.entries.some((e) => e.player_id === id)) throw new Error('Turnuvaya katılmış bir oyuncu silinemez.'); d.players = d.players.filter((p) => p.id !== id); d.history = d.history.filter((h) => h.player_id !== id); }); },
    history: async (id) => load().history.filter((h) => h.player_id === id),
    tournaments: async () => load().tournaments.sort((a, b) => b.played_on.localeCompare(a.played_on) || b.created_at.localeCompare(a.created_at)),
    async bundle(id) {
      const d = load(), tournament = d.tournaments.find((t) => t.id === id);
      return tournament ? { tournament, players: d.players, entries: d.entries.filter((e) => e.tournament_id === id), scores: d.scores.filter((s) => s.tournament_id === id) } : null;
    },
    async createTournament(t, entries) {
      const id = uid();
      save((d) => { d.tournaments.push({ ...t, id, tie_rule: 2, created_at: new Date().toISOString(), finished_at: null }); d.entries.push(...entries.map((e) => ({ ...e, ...blank, tournament_id: id }))); });
      return id;
    },
    async updateTournament(id, patch) {
      save((d) => {
        const t = d.tournaments.find((x) => x.id === id)!;
        if (t.status === 'finished' && patch.played_on) {
          if (patch.played_on > today()) throw new Error('Bitmiş bir turnuvanın tarihi ileri bir gün olamaz.');
          const date = patch.played_on, mine = new Set(d.entries.filter((e) => e.tournament_id === id).map((e) => e.player_id));
          const other = d.tournaments.find((o) => o.status === 'finished' && o.id !== id && (o.finished_at! < t.finished_at! ? o.played_on > date : o.played_on < date) && d.entries.some((e) => e.tournament_id === o.id && mine.has(e.player_id)));
          if (other) throw new Error(`Bu tarih seçilemez: aynı oyuncuların "${other.name}" turnuvası ile sırası değişir. Puanlar tarih sırasıyla işlendiği için önce turnuvaları yeniden açın.`);
          d.history.forEach((h) => { if (h.tournament_id === id) h.on_date = date; });
        }
        Object.assign(t, patch);
      });
    },
    async deleteTournament(id) { save((d) => { d.tournaments = d.tournaments.filter((t) => t.id !== id); d.entries = d.entries.filter((e) => e.tournament_id !== id); d.scores = d.scores.filter((s) => s.tournament_id !== id); }); },
    async putEntries(id, list) { save((d) => { list.forEach((e) => { const x = d.entries.find((q) => q.tournament_id === id && q.player_id === e.player_id); x ? Object.assign(x, e) : d.entries.push({ ...e, ...blank, tournament_id: id }); }); }); },
    async removeEntry(id, p) { save((d) => { d.entries = d.entries.filter((e) => !(e.tournament_id === id && e.player_id === p)); }); },
    async saveScores(list) { save((d) => { list.forEach((s) => { d.scores = [...d.scores.filter((x) => !(x.tournament_id === s.tournament_id && x.match_key === s.match_key)), s]; }); }); },
    async deleteScore(id, k) { save((d) => { d.scores = d.scores.filter((x) => !(x.tournament_id === id && x.match_key === k)); }); },
    async finish(id, result) {
      save((d) => {
        const t = d.tournaments.find((x) => x.id === id)!;
        if (t.played_on > today()) throw new Error('Turnuva tarihi ileri bir gün. Bitirmeden önce tarihi düzeltin.');
        const later = d.tournaments.find((x) => x.status === 'finished' && x.played_on > t.played_on && d.entries.some((e) => e.tournament_id === x.id && result.some((r) => r.id === e.player_id)));
        if (later) throw new Error(`Bu oyuncuların daha ileri tarihli "${later.name}" turnuvası bitirilmiş. Puanlar tarih sırasıyla işlendiği için önce onu yeniden açın.`);
        result.forEach((r) => {
          const p = d.players.find((q) => q.id === r.id)!; p.rating = r.after; p.matches += r.matches; p.wins += r.wins; record(d, p, 'tournament', t);
          Object.assign(d.entries.find((e) => e.tournament_id === id && e.player_id === r.id)!, { rating_before: r.before, rating_after: r.after, played: r.matches, won: r.wins });
        });
        Object.assign(t, { status: 'finished', finished_at: new Date().toISOString() });
      });
    },
    async reopen(id) {
      save((d) => {
        const mine = d.entries.filter((e) => e.tournament_id === id) as (Entry & { played: number; won: number })[];
        if (mine.some((e) => d.players.find((p) => p.id === e.player_id)!.rating !== e.rating_after)) throw new Error('Bu oyuncuların puanı sonradan değişti, turnuva yeniden açılamaz.');
        mine.forEach((e) => { const p = d.players.find((q) => q.id === e.player_id)!; p.rating = e.rating_before!; p.matches -= e.played; p.wins -= e.won; Object.assign(e, blank); });
        d.history = d.history.filter((h) => h.tournament_id !== id);
        Object.assign(d.tournaments.find((t) => t.id === id)!, { status: 'active', finished_at: null });
      });
    },
    subscribe(cb) { subs.add(cb); window.addEventListener('storage', cb); return () => { subs.delete(cb); window.removeEventListener('storage', cb); }; },
    onUser(cb) { cb({ email: 'demo', editor: true }); return () => {}; },
    async signIn() {}, async signOut() {},
  };
}
