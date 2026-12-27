import { useState } from 'react';
import { store } from '../data/store';
import { useAction } from '../hooks';
import type { Match, Score, Tournament } from '../lib/types';
import type { Model } from '../lib/model';
import { Alert, Dialog, signed } from './ui';

export interface Ctx { t: Tournament; model: Model; canEdit: boolean; editor: boolean; open: (m: Match) => void }
export const nameOf = (model: Model, id: string | null, fallback = '') => (id ? model.player.get(id)?.name ?? '?' : fallback);

export function MatchBox({ m, c, meta }: { m: Match; c: Ctx; meta?: string }) {
  if (m.bye) return <div className="match bye"><b>{nameOf(c.model, m.p1, m.l1)}</b><span>Bu turu maçsız geçer</span></div>;
  const line = (id: string | null, label: string, sets?: number, change?: number | null) => (
    <div className={'side' + (id && m.winner === id ? ' win' : '') + (!id || m.loser === id ? ' dim' : '')}>
      <span className="who">{nameOf(c.model, id, label)}</span>{change != null && <small className={'delta' + (change > 0 ? ' up' : '')}>{signed(change)}</small>}<span className="sets">{sets ?? ''}</span>
    </div>);
  const over = c.t.status === 'finished' && !m.score;
  const where = over ? 'Oynanmadı' : m.next ? 'Sırada' : m.planned ? (meta ? '' : 'Bekliyor') : meta ? '' : `Masa ${m.table! + 1}`;
  // The button stretches over the whole box, so the box itself can be tapped.
  return (
    <div className={'match' + (m.live ? ' live' : '')}>
      {line(m.p1, m.l1, m.score?.s1, m.change1)}{line(m.p2, m.l2, m.score?.s2, m.change2)}
      <div className="foot">
        <span className="who">{m.live ? <b className="now">Masa {m.table! + 1}, oynanıyor</b> : [meta, meta ? where.toLocaleLowerCase('tr') : where, m.score?.walkover ? 'hükmen' : ''].filter(Boolean).join(', ')}</span>
        {c.canEdit && !over && m.p1 && m.p2 && <button className={'link stretch' + (m.locked ? ' locked' : '')} onClick={() => c.open(m)}>{m.locked ? 'Kilitli' : m.score ? 'Düzenle' : 'Skor gir'}</button>}
      </div>
    </div>
  );
}

export const toScore = (tournament: string, m: Match, r: { s1: number; s2: number; walkover: boolean }): Score => ({
  tournament_id: tournament, match_key: m.key, stage: m.stage, round: m.round, slot: m.slot, p1: m.p1!, p2: m.p2!, ...r });

const OPTIONS: [number, number][] = [[3, 0], [3, 1], [3, 2], [2, 3], [1, 3], [0, 3]];

export function ScoreDialog({ m, c, onClose, onSaved }: { m: Match; c: Ctx; onClose: () => void; onSaved: () => Promise<void> }) {
  const [pick, setPick] = useState<{ s1: number; s2: number; walkover: boolean } | null>(m.score);
  const a = useAction();
  const n1 = nameOf(c.model, m.p1), n2 = nameOf(c.model, m.p2);
  if (m.locked) return <Dialog title="Skor kilitli" onClose={onClose}><p>{m.locked}</p><button className="primary" onClick={onClose}>Tamam</button></Dialog>;
  const done = async (f: () => Promise<void>) => { if (await a.run(async () => { await f(); await onSaved(); })) onClose(); };
  const save = () => pick && done(() => store.saveScores([toScore(c.t.id, m, pick)]));
  const is = (s1: number, s2: number, w: boolean) => pick?.s1 === s1 && pick.s2 === s2 && pick.walkover === w;
  return (
    <Dialog title="Skor gir" onClose={onClose}>
      <p className="muted">{m.title}</p>
      <div className="versus"><b>{n1}</b><b>{n2}</b></div>
      <div className="scores">{OPTIONS.map(([x, y]) => (
        <button key={`${x}${y}`} aria-pressed={is(x, y, false)} onClick={() => setPick({ s1: x, s2: y, walkover: false })}>{x}–{y}</button>))}</div>
      <div className="walk">
        <button aria-pressed={is(0, 3, true)} onClick={() => setPick({ s1: 0, s2: 3, walkover: true })}>{n1} gelmedi</button>
        <button aria-pressed={is(3, 0, true)} onClick={() => setPick({ s1: 3, s2: 0, walkover: true })}>{n2} gelmedi</button>
      </div>
      <Alert>{a.error}</Alert>
      <div className="between">
        {m.score ? <button className="link danger" disabled={a.busy} onClick={() => done(() => store.deleteScore(c.t.id, m.key))}>Skoru sil</button> : <span />}
        <button className="primary" disabled={!pick || a.busy} onClick={save}>Kaydet</button>
      </div>
    </Dialog>
  );
}
