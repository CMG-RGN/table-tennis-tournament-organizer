import { useState } from 'react';
import { store } from '../data/store';
import { formatDate, isDate } from '../lib/dates';
import { useAction } from '../hooks';
import { nameOf, toScore, type Ctx } from '../components/match';
import { Alert, Dialog } from '../components/ui';
import type { Bundle } from '../lib/types';

interface Props { c: Ctx; onClose: () => void; onSaved: () => Promise<void> }

export function Settings({ c: { t, model }, onClose, onSaved }: Props) {
  const [name, setName] = useState(t.name), [tables, setTables] = useState(t.tables), [date, setDate] = useState(t.played_on);
  const a = useAction();
  const fixed = t.type === 'groups' && model.played > 0;
  const save = async () => { if (await a.run(async () => {
    if (!name.trim()) throw new Error('Turnuva adını yazın.');
    if (!isDate(date)) throw new Error('Geçerli bir turnuva tarihi seçin.');
    await store.updateTournament(t.id, { name: name.trim(), played_on: date, ...(tables !== t.tables ? { tables } : {}) });
    await onSaved();
  })) onClose(); };
  return (
    <Dialog title="Turnuva ayarları" onClose={onClose}>
      <label>Turnuva adı<input value={name} maxLength={80} onChange={(e) => setName(e.target.value)} /></label>
      <label>Tarih<input type="date" value={date} min="2000-01-01" max="2100-12-31" onChange={(e) => setDate(e.target.value)} />{isDate(date) && <span className="muted hint">{formatDate(date)}</span>}</label>
      <div className="field"><b id="ayar-masa">Masa sayısı</b><div className="stepper">
        <button disabled={fixed} aria-label="Masa azalt" onClick={() => setTables(Math.max(1, tables - 1))}>−</button><output aria-labelledby="ayar-masa">{tables}</output><button disabled={fixed} aria-label="Masa artır" onClick={() => setTables(Math.min(50, tables + 1))}>+</button></div>
        <span className="muted">{fixed ? 'Her grup tek masada oynadığı için ilk skordan sonra değiştirilemez.' : 'Değişiklik, sıradaki maçlara hemen uygulanır.'}</span></div>
      <Alert>{a.error}</Alert>
      <div className="between"><button className="link" onClick={onClose}>Vazgeç</button><button className="primary" disabled={a.busy} onClick={save}>Kaydet</button></div>
    </Dialog>
  );
}

/** Records every remaining match of a player who left as a walkover loss, wherever the opponent is known. */
export function Withdraw({ c: { t, model }, onClose, onSaved }: Props) {
  const [id, setId] = useState('');
  const a = useAction();
  const left = (p: string) => model.matches.filter((m) => !m.score && !m.locked && m.p1 && m.p2 && (m.p1 === p || m.p2 === p));
  const players = model.seeds.map((e) => e.player_id).filter((p) => left(p).length);
  const mine = id ? left(id) : [];
  const save = async () => { if (await a.run(async () => {
    await store.saveScores(mine.map((m) => toScore(t.id, m, m.p1 === id ? { s1: 0, s2: 3, walkover: true } : { s1: 3, s2: 0, walkover: true })));
    await onSaved();
  })) onClose(); };
  return (
    <Dialog title="Oyuncu çekildi" onClose={onClose}>
      <label>Çekilen oyuncu<select value={id} onChange={(e) => setId(e.target.value)}><option value="">Seçin</option>{players.map((p) => <option key={p} value={p}>{nameOf(model, p)}</option>)}</select></label>
      {id && <p>Kalan {mine.length} maçı hükmen 0–3 yazılır: {mine.map((m) => nameOf(model, m.p1 === id ? m.p2 : m.p1)).join(', ')}. Oynanmış maçları değişmez.</p>}
      {t.type === 'groups' && <p className="muted">Oyuncu elemelere de yerleşirse aynı işlemi orada tekrarlayın.</p>}
      <Alert>{a.error}</Alert>
      <div className="between"><button className="link" onClick={onClose}>Vazgeç</button><button className="primary" disabled={!mine.length || a.busy} onClick={save}>Hükmen kaydet</button></div>
    </Dialog>
  );
}

/** Locks or unlocks all scores. Ratings already follow every match; they are taken back only if the tournament ends early and the user wants that. */
export function FinishDialog({ c: { t, model }, b, onClose, onSaved }: Props & { b: Bundle }) {
  const finishing = t.status === 'active', early = finishing && !model.allDone;
  const [keep, setKeep] = useState<boolean | undefined>();
  const a = useAction();
  const run = async () => { if (await a.run(async () => { await (finishing ? store.finish(t.id, b.scores, early ? keep : undefined) : store.reopen(t.id)); await onSaved(); })) onClose(); };
  const choice = (value: boolean, title: string, text: string) => (
    <label className={'choice' + (keep === value ? ' on' : '')}><input type="radio" name="keep" checked={keep === value} onChange={() => setKeep(value)} /><span><b>{title}</b>{text}</span></label>);
  return (
    <Dialog title={early ? 'Turnuva erken bitirilsin mi?' : finishing ? 'Turnuva bitirilsin mi?' : 'Turnuva yeniden açılsın mı?'} onClose={onClose}>
      {early ? <>
        <p>{model.total} maçtan {model.played} tanesi oynandı. Kalan {model.total - model.played} maç oynanmamış sayılır ve skorlar kilitlenir.</p>
        <fieldset><legend>Bu turnuvanın puanları ne olsun?</legend>
          {choice(true, 'Şimdiye kadarki puanlar kalsın', 'Oynanan maçların puan değişiklikleri geçerli olur.')}
          {choice(false, 'Bu turnuvanın bütün puanları silinsin', 'Oyuncuların bu turnuvada kazandığı ve kaybettiği puanlar geri alınır. Skorlar bilgi için kalır.')}</fieldset></>
        : <p>{finishing ? 'Skorlar kilitlenir ve turnuva tamamlananlar arasına taşınır.' : t.rated ? 'Skorlar yeniden düzenlenebilir. Değişen maçların puanları da güncellenir.' : 'Skorlar yeniden düzenlenebilir. Silinen puanlar, oyuncuların şimdiki puanlarına göre yeniden hesaplanır.'}</p>}
      <Alert>{a.error}</Alert>
      <div className="between"><button className="link" onClick={onClose}>Vazgeç</button><button className="primary" disabled={a.busy || (early && keep === undefined)} onClick={run}>{finishing ? 'Bitir' : 'Yeniden aç'}</button></div>
    </Dialog>
  );
}
