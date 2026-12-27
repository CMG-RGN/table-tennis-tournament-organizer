import type { Entry, Id, Player, RatingChange, Score, Tournament } from '../lib/types';
import { today, tomorrow } from '../lib/dates';
import { foldHistory } from '../lib/history';
import { START_RATING, exchange, lossFor } from '../lib/rating';
import type { Store } from './store';

/** For trying the site without Supabase: everything lives in this browser's storage. */
interface Data { players: Player[]; tournaments: Tournament[]; entries: Entry[]; scores: Score[]; history: RatingChange[] }
const KEY = 'table-tennis-demo-v6';
const names: [string, number][] = [['Kerem Doğan', 1810], ['Ece Polat', 1765], ['Emre Yılmaz', 1740], ['Mert Şahin', 1702], ['Zeynep Arslan', 1655], ['Selin Kaya', 1610], ['Barış Güneş', 1574], ['Elif Koç', 1530], ['Hakan Yıldız', 1512], ['Onur Kılıç', 1488], ['Tolga Acar', 1450], ['Burak Demir', 1406], ['Can Öztürk', 1362], ['Derya Şen', 1340], ['Deniz Aydın', 1295], ['Ayşe Çelik', 1220]];

export function demoStore(): Store {
  const uid = () => 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
  const record = (d: Data, r: Omit<RatingChange, 'id'>) => { d.history.push({ id: Math.max(0, ...d.history.map((h) => h.id)) + 1, ...r }); };
  const byHand = (d: Data, player_id: Id, kind: 'start' | 'manual', change: number) =>
    record(d, { player_id, kind, change, tournament_id: null, on_date: today(), match_key: null, opponent_id: null, won: null });
  const load = (): Data => {
    try { const d = JSON.parse(localStorage.getItem(KEY) ?? '') as Data; if (d.players) return d; } catch { /* first visit */ }
    const d: Data = { players: names.map(([name, rating], i) => ({ id: 'sample' + i, name, rating, matches: 0, wins: 0 })), tournaments: [], entries: [], scores: [], history: [] };
    d.players.forEach((p) => byHand(d, p.id, 'start', p.rating));
    return d;
  };
  const subs = new Set<() => void>();
  const save = (f: (d: Data) => void) => { const d = load(); f(d); localStorage.setItem(KEY, JSON.stringify(d)); subs.forEach((s) => s()); };
  const low = (s: string) => s.trim().toLocaleLowerCase('tr');
  const unique = (d: Data, name: string, id?: Id) => { if (d.players.some((p) => p.id !== id && low(p.name) === low(name))) throw new Error('Bu isim zaten kayıtlı. Ayırt edici bir isim yazın.'); };
  const player = (d: Data, id: Id) => d.players.find((p) => p.id === id)!;
  const tournament = (d: Data, id: Id) => d.tournaments.find((t) => t.id === id)!;
  /** Same as undo + sync_match() in the database. */
  const undo = (d: Data, id: Id, key?: string) => {
    const mine = (h: RatingChange) => h.tournament_id === id && (key === undefined || h.match_key === key);
    d.history.filter(mine).forEach((h) => { const p = player(d, h.player_id); p.rating -= h.change; p.matches--; if (h.won) p.wins--; });
    d.history = d.history.filter((h) => !mine(h));
  };
  const rate = (d: Data, s: Score) => {
    const [w, l] = (s.s1 > s.s2 ? [s.p1, s.p2] : [s.p2, s.p1]).map((x) => player(d, x)), gain = exchange(w.rating, l.rating), loss = lossFor(l.rating, gain);
    const row = { tournament_id: s.tournament_id, kind: 'match' as const, on_date: tournament(d, s.tournament_id).played_on, match_key: s.match_key };
    record(d, { ...row, player_id: w.id, change: gain, opponent_id: l.id, won: true }); record(d, { ...row, player_id: l.id, change: -loss, opponent_id: w.id, won: false });
    w.rating += gain; l.rating -= loss; w.matches++; l.matches++; w.wins++;
  };
  /** Same as lock_past() + fold_history() in the database. Returns the tournaments whose changes were deleted. */
  const fold = (d: Data, ids: Id[], before: string) => {
    if (before > tomorrow()) throw new Error('En geç yarının tarihi seçilebilir.');
    const past = new Set(d.tournaments.filter((t) => t.status === 'finished' && t.played_on < before).map((t) => t.id));
    ids.forEach((id) => {
      const { gone, kept } = foldHistory(d.history.filter((h) => h.player_id === id), before, today(), (t) => past.has(t)), p = player(d, id);
      p.matches -= gone.filter((h) => h.kind === 'match').length; p.wins -= gone.filter((h) => h.won).length;
      d.history = [...d.history.filter((h) => h.player_id !== id), ...kept];
    });
    return past;
  };
  return {
    demo: true,
    players: async () => load().players.sort((a, b) => b.rating - a.rating),
    async addPlayer(name, rating = START_RATING) { const p = { id: uid(), name: name.trim(), rating, matches: 0, wins: 0 }; save((d) => { unique(d, name); d.players.push(p); byHand(d, p.id, 'start', rating); }); return p; },
    async updatePlayer(id, patch) { save((d) => { unique(d, patch.name, id); const p = player(d, id), old = p.rating; Object.assign(p, patch); if (p.rating !== old) byHand(d, id, 'manual', p.rating - old); }); },
    async deletePlayer(id) { save((d) => { if (d.entries.some((e) => e.player_id === id)) throw new Error('Turnuvaya katılmış bir oyuncu silinemez.'); d.players = d.players.filter((p) => p.id !== id); d.history = d.history.filter((h) => h.player_id !== id); }); },
    history: async (id) => load().history.filter((h) => h.player_id === id),
    tournaments: async () => load().tournaments.sort((a, b) => b.played_on.localeCompare(a.played_on) || b.created_at.localeCompare(a.created_at)),
    async bundle(id) {
      const d = load(), t = tournament(d, id), mine = (x: { tournament_id: Id | null }) => x.tournament_id === id;
      return t ? { tournament: t, players: d.players, entries: d.entries.filter(mine), scores: d.scores.filter(mine), ratings: d.history.filter(mine) } : null;
    },
    async createTournament(t, entries) {
      const id = uid();
      save((d) => { d.tournaments.push({ ...t, id, tie_rule: 2, rated: true, ended_early: false, created_at: new Date().toISOString(), finished_at: null }); d.entries.push(...entries.map((e) => ({ ...e, tournament_id: id }))); });
      return id;
    },
    async updateTournament(id, patch) {
      save((d) => {
        const t = tournament(d, id);
        if (t.status === 'finished' && patch.played_on && patch.played_on > today()) throw new Error('Bitmiş bir turnuvanın tarihi ileri bir gün olamaz.');
        Object.assign(t, patch);
        d.history.forEach((h) => { if (h.tournament_id === id) h.on_date = t.played_on; });
      });
    },
    async deleteTournament(id) { save((d) => { undo(d, id); d.tournaments = d.tournaments.filter((t) => t.id !== id); d.entries = d.entries.filter((e) => e.tournament_id !== id); d.scores = d.scores.filter((s) => s.tournament_id !== id); }); },
    async putEntries(id, list) { save((d) => { list.forEach((e) => { const x = d.entries.find((q) => q.tournament_id === id && q.player_id === e.player_id); if (x) Object.assign(x, e); else d.entries.push({ ...e, tournament_id: id }); }); }); },
    async removeEntry(id, p) { save((d) => { d.entries = d.entries.filter((e) => !(e.tournament_id === id && e.player_id === p)); }); },
    async saveScores(list) {
      save((d) => list.forEach((s, i) => {
        const old = d.scores.find((x) => x.tournament_id === s.tournament_id && x.match_key === s.match_key);
        const same = old && old.p1 === s.p1 && old.p2 === s.p2 && old.s1 > old.s2 === s.s1 > s.s2;
        if (!same) { undo(d, s.tournament_id, s.match_key); rate(d, s); }
        if (old) Object.assign(old, s); else d.scores.push({ ...s, created_at: new Date(Date.now() + i).toISOString() });
      }));
    },
    async deleteScore(id, k) { save((d) => { undo(d, id, k); d.scores = d.scores.filter((x) => !(x.tournament_id === id && x.match_key === k)); }); },
    async finish(id, scores, keep) {
      save((d) => {
        const t = tournament(d, id);
        if (t.played_on > today()) throw new Error('Turnuva tarihi ileri bir gün. Bitirmeden önce tarihi düzeltin.');
        if (keep === false) undo(d, id);
        Object.assign(t, { status: 'finished', finished_at: new Date().toISOString(), rated: keep !== false, ended_early: keep !== undefined && scores.length > 0 });
      });
    },
    async reopen(id) {
      save((d) => {
        const t = tournament(d, id), scores = d.scores.filter((s) => s.tournament_id === id);
        if (!t.rated) scores.sort((a, b) => a.created_at!.localeCompare(b.created_at!)).forEach((s) => rate(d, s));
        else if (d.history.filter((h) => h.tournament_id === id).length < scores.length * 2) throw new Error('Bu turnuvanın puan geçmişi silindiği için yeniden açılamaz.');
        Object.assign(t, { status: 'active', finished_at: null, rated: true, ended_early: false });
      });
    },
    async deletePlayerHistory(id, before) { save((d) => { fold(d, [id], before); }); },
    async deleteAllHistory(before) {
      save((d) => {
        const past = fold(d, d.players.map((p) => p.id), before);
        d.tournaments = d.tournaments.filter((t) => !past.has(t.id)); d.entries = d.entries.filter((e) => !past.has(e.tournament_id)); d.scores = d.scores.filter((s) => !past.has(s.tournament_id));
      });
    },
    subscribe(cb) { subs.add(cb); window.addEventListener('storage', cb); return () => { subs.delete(cb); window.removeEventListener('storage', cb); }; },
    onUser(cb) { cb({ email: 'demo', editor: true, admin: true }); return () => {}; },
    async signIn() {}, async signOut() {},
  };
}
