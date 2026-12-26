import type { Bundle, Entry, Id, Player, RatingPoint, Score, Tournament } from '../lib/types';
import type { RatingChange } from '../lib/rating';
import { SUPABASE_KEY, SUPABASE_URL } from '../config';
import { demoStore } from './demo';
import { supabaseStore } from './supabase';

export type NewTournament = Pick<Tournament, 'name' | 'type' | 'tables' | 'third_place' | 'third_place_cons' | 'status' | 'played_on'>;
export type NewEntry = Pick<Entry, 'player_id' | 'rating_seed' | 'group_no'>;
export interface User { email: string; editor: boolean }

export interface Store {
  demo: boolean;
  players(): Promise<Player[]>;
  addPlayer(name: string, rating: number): Promise<Player>;
  updatePlayer(id: Id, patch: { name: string; rating?: number }): Promise<void>;
  deletePlayer(id: Id): Promise<void>;
  history(player: Id): Promise<RatingPoint[]>;
  tournaments(): Promise<Tournament[]>;
  bundle(id: Id): Promise<Bundle | null>;
  createTournament(t: NewTournament, entries: NewEntry[]): Promise<Id>;
  updateTournament(id: Id, patch: Partial<Pick<Tournament, 'name' | 'third_place' | 'third_place_cons' | 'status' | 'tables' | 'played_on'>>): Promise<void>;
  deleteTournament(id: Id): Promise<void>;
  putEntries(id: Id, entries: NewEntry[]): Promise<void>;
  removeEntry(id: Id, player: Id): Promise<void>;
  /** All of them are saved, or none. */
  saveScores(s: Score[]): Promise<void>;
  deleteScore(id: Id, key: string): Promise<void>;
  finish(id: Id, result: RatingChange[], scores: Score[]): Promise<void>;
  reopen(id: Id): Promise<void>;
  subscribe(onChange: () => void): () => void;
  onUser(cb: (u: User | null) => void): () => void;
  signIn(email: string, password: string): Promise<void>;
  signOut(): Promise<void>;
}
export const store: Store = SUPABASE_URL && SUPABASE_KEY ? supabaseStore(SUPABASE_URL, SUPABASE_KEY) : demoStore();
