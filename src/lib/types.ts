export type Id = string;
export type TType = 'round_robin' | 'groups';
export type Status = 'draft' | 'active' | 'finished';
export type Stage = 'round_robin' | 'group' | 'main' | 'consolation';

export interface Player { id: Id; name: string; rating: number; matches: number; wins: number }
export interface Tournament {
  id: Id; name: string; type: TType; tables: number;
  third_place: boolean;                // 3rd place match in the main bracket
  third_place_cons: boolean;           // 3rd place match in the consolation bracket
  tie_rule: number;                    // ties of 3+: 2 = set difference, 1 = sets won (old tournaments)
  played_on: string;                   // YYYY-MM-DD
  status: Status; created_at: string; finished_at: string | null;
}
export interface Entry {
  tournament_id: Id; player_id: Id; rating_seed: number; group_no: number | null;
  rating_before: number | null; rating_after: number | null;
}
/** Entered scores are the only source of truth. Everything else is computed from them. */
export interface Score {
  tournament_id: Id; match_key: string; stage: Stage; round: number; slot: number;
  p1: Id; p2: Id; s1: number; s2: number; walkover: boolean; updated_at?: string;
}
export interface Bundle { tournament: Tournament; entries: Entry[]; scores: Score[]; players: Player[] }

export interface Match {
  key: string; stage: Stage; round: number; slot: number;
  title: string;                       // shown to users, e.g. "A grubu"
  p1: Id | null; p2: Id | null;        // null: not known yet
  l1: string; l2: string;              // text to show while the player is unknown
  bye: boolean;                        // only one player, no match is played
  score: { s1: number; s2: number; walkover: boolean } | null;
  winner: Id | null; loser: Id | null;
  locked: string | null;               // if set, the score cannot change; holds the reason
  table: number | null; row: number | null;
  live: boolean;                       // should be played now
  next: boolean;                       // next on its table, but cannot start yet
}
export interface RatingPoint {
  id: number; player_id: Id; tournament_id: Id | null;
  kind: 'start' | 'manual' | 'tournament'; rating: number; on_date: string;
}
export interface Row {
  id: Id; played: number; won: number; lost: number; setW: number; setL: number; points: number;
}
export interface Tie { ids: Id[]; sets: Record<Id, { won: number; lost: number }>; draw: boolean }
export interface Ranked { rank: number; id: Id; reached: string; lostTo: Id | null }
/** Round number of the 3rd place match in a bracket. */
export const THIRD = 90;
