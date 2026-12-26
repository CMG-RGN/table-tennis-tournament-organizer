export type Id = string;
export type TType = 'herkes' | 'grup';
export type Status = 'taslak' | 'aktif' | 'bitti';
export type Stage = 'herkes' | 'grup' | 'ana' | 'teselli';

export interface Player { id: Id; name: string; rating: number; matches: number; wins: number }
export interface Tournament {
  id: Id; name: string; type: TType; tables: number;
  third_place: boolean;                // ana tabloda 3.'lük maçı
  third_place_cons: boolean;           // teselli tablosunda 3.'lük maçı
  tie_rule: number;                    // 3+ eşitlik: 2 = set averajı, 1 = kazanılan set (eski turnuvalar)
  status: Status; created_at: string; finished_at: string | null;
}
export interface Entry {
  tournament_id: Id; player_id: Id; rating_seed: number; group_no: number | null;
  rating_before: number | null; rating_after: number | null;
}
/** Veritabanındaki tek "gerçek": girilen skorlar. Geri kalan her şey bunlardan hesaplanır. */
export interface Score {
  tournament_id: Id; match_key: string; stage: Stage; round: number; slot: number;
  p1: Id; p2: Id; s1: number; s2: number; walkover: boolean; updated_at?: string;
}
export interface Bundle { tournament: Tournament; entries: Entry[]; scores: Score[]; players: Player[] }

export interface Match {
  key: string; stage: Stage; round: number; slot: number;
  title: string;                       // "A grubu", "Ana tablo, yarı final"
  p1: Id | null; p2: Id | null;        // null: henüz belli değil
  l1: string; l2: string;              // oyuncu belli değilse gösterilecek yazı
  bye: boolean;                        // tek oyuncu var, maç oynanmaz
  score: { s1: number; s2: number; walkover: boolean } | null;
  winner: Id | null; loser: Id | null;
  locked: string | null;               // doluysa skor değiştirilemez; sebebi yazar
  table: number | null; row: number | null;
  live: boolean;                       // şu anda oynanmalı
  next: boolean;                       // masanın sıradaki maçı, ama henüz başlayamaz
}
export interface Row {
  id: Id; played: number; won: number; lost: number; setW: number; setL: number; points: number;
}
export interface Tie { ids: Id[]; sets: Record<Id, { won: number; lost: number }>; draw: boolean }
export interface Ranked { rank: number; id: Id; reached: string; lostTo: Id | null }
/** Eleme tablosunda 3.'lük maçının tur numarası. */
export const THIRD = 90;
