import { useMemo, useState } from 'react';
import { NavLink, Navigate, useParams, Link } from 'react-router-dom';
import { store } from '../data/store';
import { useAction, useLive, useUser } from '../hooks';
import { buildModel, type Model } from '../lib/model';
import { computeRatings } from '../lib/rating';
import type { Bundle, Match, Row } from '../lib/types';
import { Bracket } from '../components/Bracket';
import { MatchBox, ScoreDialog, nameOf, type Ctx } from '../components/match';
import { Alert, Dialog, Loading } from '../components/ui';
import Groups from './Groups';

export default function TournamentPage() {
  const { id = '', tab = 'yapi' } = useParams();
  const { data, error, reload } = useLive(() => store.bundle(id), [id]);
  const { user } = useUser();
  const [openKey, setOpenKey] = useState<string | null>(null);
  const model = useMemo(() => (data ? buildModel(data) : null), [data]);
  if (data === undefined) return <Loading error={error} />;
  if (!data || !model) return <><h1>Turnuva bulunamadı</h1><p>Bağlantı hatalı olabilir veya turnuva silinmiş olabilir. <Link to="/">Turnuvalara dön</Link></p></>;
  const t = data.tournament, editor = !!user?.editor;
  if (tab === 'gruplar') return t.type === 'grup' ? <Groups b={data} model={model} editor={editor} reload={reload} /> : <Navigate to="../yapi" replace relative="path" />;
  if (t.status === 'taslak') return <><h1>{t.name}</h1><p>Bu turnuva henüz başlamadı. <Link to={`/turnuva/${id}/gruplar`}>Gruplara bak</Link></p></>;
  const c: Ctx = { t, model, canEdit: editor, open: (m) => setOpenKey(m.key) };
  const open = openKey ? model.matches.find((m) => m.key === openKey) : null;
  return (
    <>
      <Alert>{error && `Güncel skorlar alınamadı: ${error}`}</Alert>
      <nav className="tabs mobile-tabs"><NavLink to={`/turnuva/${id}/yapi`}>Turnuva yapısı</NavLink><NavLink to={`/turnuva/${id}/masalar`}>Masalar</NavLink><NavLink to={`/turnuva/${id}/sonuclar`}>Sonuçlar</NavLink></nav>
      {tab === 'masalar' ? <Tables c={c} /> : tab === 'sonuclar' ? <Results c={c} b={data} reload={reload} /> : <Structure c={c} reload={reload} />}
      {open && <ScoreDialog key={open.key} m={open} c={c} onClose={() => setOpenKey(null)} onSaved={reload} />}
    </>
  );
}

const head = (c: Ctx) => `${c.model.played} / ${c.model.total} maç tamamlandı.`;

function StandingTable({ rows, model, top = 0 }: { rows: Row[]; model: Model; top?: number }) {
  return <div className="scroll"><table className="standing"><thead><tr><th>Sıra</th><th>Oyuncu</th><th className="r"><abbr title="Oynadığı maç">O</abbr></th><th className="r"><abbr title="Galibiyet">G</abbr></th><th className="r"><abbr title="Mağlubiyet">M</abbr></th><th className="r">Set</th><th className="r">Puan</th></tr></thead>
    <tbody>{rows.map((r, i) => <tr key={r.id} className={i < top ? 'hl' : ''}><td>{i + 1}</td><th scope="row">{nameOf(model, r.id)}</th><td className="r">{r.played}</td><td className="r">{r.won}</td><td className="r">{r.lost}</td><td className="r">{r.setW}–{r.setL}</td><td className="r"><b>{r.points}</b></td></tr>)}</tbody></table></div>;
}

function Structure({ c, reload }: { c: Ctx; reload: () => Promise<void> }) {
  const { t, model } = c;
  const groupsDone = model.groups.length > 0 && model.groups.every((g) => g.done);
  const [view, setView] = useState<'grup' | 'ana' | 'teselli'>(groupsDone ? 'ana' : 'grup');
  const a = useAction();
  if (t.type === 'herkes') return (
    <>
      <h1>{t.name}</h1><p className="lead">Herkes herkesle, {model.seeds.length} oyuncu, {t.tables} masa. {head(c)}</p>
      <div className="rr">{model.rounds.map((r, i) => <section key={i}><h2>{i + 1}. tur</h2>{r.map((m) => <MatchBox key={m.key} m={m} c={c} />)}</section>)}</div>
      <h2 className="gap">Karşılaşma tablosu</h2><Matrix c={c} />
    </>);
  const b = view === 'ana' ? model.main : model.cons;
  return (
    <>
      <div className="between head"><div><h1>{t.name}</h1><p className="lead">{head(c)}{c.canEdit && !model.played && <> <Link to={`/turnuva/${t.id}/gruplar`}>Grupları düzenle</Link></>}</p></div>
        <div className="tabs" role="group" aria-label="Aşama">{([['grup', 'Grup aşaması'], ['ana', 'Ana tablo'], ['teselli', 'Teselli tablosu']] as const).map(([k, l]) => <button key={k} aria-pressed={view === k} onClick={() => setView(k)}>{l}</button>)}</div></div>
      {view === 'grup' ? <>
        <div className="groups">{model.groups.map((g) => (
          <section key={g.no} className="panel"><div className="between"><h2>{g.name}</h2><b className="muted">Masa {g.table + 1}{g.done ? ', tamamlandı' : ''}</b></div>
            <StandingTable rows={g.rows} model={model} top={2} />
            <div className="two">{g.matches.map((m, i) => <MatchBox key={m.key} m={m} c={c} meta={`${i + 1}. maç`} />)}</div>
            {g.done && <TieNotes ties={g.ties} model={model} />}</section>))}</div>
        <p className="muted">O: oynadığı maç, G: galibiyet, M: mağlubiyet. Mavi satırlar ana tabloya, diğerleri teselli tablosuna gider.</p>
      </> : b && <>
        <div className="card row">
          <label className="check"><input type="checkbox" checked={t.third_place} disabled={!c.canEdit || a.busy || model.thirdLocked} onChange={() => a.run(async () => { await store.updateTournament(t.id, { third_place: !t.third_place }); await reload(); })} /><span><b>3.’lük maçı oynansın</b>{model.thirdLocked && t.status !== 'bitti' ? 'Maç oynandı. Değiştirmek için önce 3.’lük maçı skorlarını silin.' : t.third_place ? '3. ve 4. sırayı bu maç belirler.' : 'Kapalıyken şampiyona yenilen 3., ikinciye yenilen 4. olur.'}</span></label>
          <span className="muted">{groupsDone ? 'Sonraki turu oynanmış maçların skoru kilitlenir.' : 'Oyuncular grup maçları bitince yerleşir.'}</span></div>
        <Alert>{a.error}</Alert>
        <section className="panel"><h2>{view === 'ana' ? 'Ana tablo' : 'Teselli tablosu'}</h2><p className="muted">{view === 'ana' ? 'Gruplarını 1. ve 2. bitirenler' : 'Gruplarını 3., 4. ve 5. bitirenler'}</p><Bracket b={b} c={c} /></section>
      </>}
    </>
  );
}

function Matrix({ c: { model } }: { c: Ctx }) {
  const ids = model.seeds.map((e) => e.player_id), pts = new Map(model.rows.map((r) => [r.id, r.points]));
  const cell = (a: string, b: string) => { const m = model.matches.find((x) => (x.p1 === a && x.p2 === b) || (x.p1 === b && x.p2 === a)); return !m?.score ? '' : m.p1 === a ? `${m.score.s1}–${m.score.s2}` : `${m.score.s2}–${m.score.s1}`; };
  return <div className="scroll"><table className="matrix"><thead><tr><th>Oyuncu</th>{ids.map((x, i) => <th key={x} title={nameOf(model, x)}>{i + 1}</th>)}<th className="r">Puan</th></tr></thead>
    <tbody>{ids.map((a, i) => <tr key={a}><th scope="row">{i + 1}. {nameOf(model, a)}</th>{ids.map((b) => <td key={b} className={a === b ? 'self' : ''}>{a === b ? '' : cell(a, b)}</td>)}<td className="r"><b>{pts.get(a)}</b></td></tr>)}</tbody></table></div>;
}

function TieNotes({ ties, model }: { ties: Model['ties']; model: Model }) {
  if (!ties.length) return null;
  return <div className="ties"><h3>Eşitlik nasıl bozuldu?</h3>{ties.map((x, i) => <p key={i}>{x.ids.map((id) => nameOf(model, id)).join(', ')}: {x.ids.length === 2 ? 'puanları eşit, aralarındaki maçı kazanan üstte.' :
    `puanları eşit. Aralarındaki maçlarda kazandıkları set: ${x.ids.map((id) => `${nameOf(model, id)} ${x.sets[id]}`).join(', ')}.`}{x.ids.length > 2 && !x.draw && new Set(Object.values(x.sets)).size < x.ids.length && (new Set(Object.values(x.sets)).size === 1 ? ' Setler de eşit, set farkına bakıldı.' : ' Seti eşit olanlarda aralarındaki maçı kazanan üstte.')}{x.draw && ' Set farkları da eşit olduğu için kura çekildi.'}</p>)}</div>;
}

function Tables({ c }: { c: Ctx }) {
  const { model, t } = c;
  const cell = (m: Match | null) => m && (
    <div className="between"><div><small className="muted">{m.title}</small><div><b>{nameOf(model, m.p1, m.l1)} – {nameOf(model, m.p2, m.l2)}</b></div></div>
      {m.live ? <button className="link now" disabled={!c.canEdit} onClick={() => c.open(m)}>Oynanıyor</button> : m.score ? <b className="big">{m.score.s1}–{m.score.s2}</b> : null}</div>);
  return (
    <>
      <h1>Masa programı</h1><p className="lead">{t.name}. {head(c)} Bir masadaki maç bitince o masanın sıradaki maçı başlar.</p>
      <div className="scroll"><table className="tables" style={{ minWidth: 70 + t.tables * 270 }}><thead><tr><th style={{ width: 60 }}>Sıra</th>{Array.from({ length: t.tables }, (_, i) => <th key={i}>Masa {i + 1}</th>)}</tr></thead>
        <tbody>{model.grid.map((r, i) => <tr key={i}><td>{i + 1}</td>{r.map((m, j) => <td key={j} className={m?.live ? 'livecell' : ''}>{cell(m)}</td>)}</tr>)}</tbody></table></div>
    </>
  );
}

function Results({ c, b, reload }: { c: Ctx; b: Bundle; reload: () => Promise<void> }) {
  const { model, t } = c;
  const [ask, setAsk] = useState<'bitir' | 'ac' | null>(null);
  const a = useAction();
  const finish = () => a.run(async () => {
    const now = new Map(b.entries.map((e) => [e.player_id, model.player.get(e.player_id)!.rating]));
    await store.finish(t.id, computeRatings(now, model.matches.map((m) => ({ winner: m.winner!, loser: m.loser! }))), b.scores);
    await reload(); setAsk(null);
  });
  const ranking = (title: string, x: Model['main']) => x && <section><h2>{title}</h2>{!x.ranking ? <p className="card muted">Sıralama, son maç oynanınca belli olur.</p> :
    <div className="scroll"><table><thead><tr><th>Sıra</th><th>Oyuncu</th><th>Ulaştığı tur</th><th>Yenildiği oyuncu</th></tr></thead><tbody>{x.ranking.map((r) => <tr key={r.id} className={r.rank === 1 ? 'hl' : ''}><td>{r.rank}</td><th scope="row">{nameOf(model, r.id)}</th><td>{r.reached}</td><td>{nameOf(model, r.lostTo)}</td></tr>)}</tbody></table></div>}</section>;
  return (
    <>
      <div className="between head"><div><h1>Sonuçlar</h1><p className="lead">{t.name}. {t.status === 'bitti' ? 'Turnuva tamamlandı.' : head(c)}</p></div>
        {c.canEdit && t.status === 'aktif' && model.allDone && <button className="primary big" onClick={() => setAsk('bitir')}>Turnuvayı bitir</button>}
        {c.canEdit && t.status === 'bitti' && <button className="link" onClick={() => setAsk('ac')}>Turnuvayı yeniden aç</button>}</div>
      {c.canEdit && t.status === 'aktif' && model.allDone && <p className="note">Tüm maçlar oynandı. Oyuncu puanlarının güncellenmesi için turnuvayı bitirin.</p>}
      {t.type === 'herkes' ? <><StandingTable rows={model.rows} model={model} top={model.allDone ? 1 : 0} />{model.allDone && <TieNotes ties={model.ties} model={model} />}</>
        : <><div className="groups">{ranking('Ana tablo sıralaması', model.main)}{ranking('Teselli sıralaması', model.cons)}</div>
          <p className="muted">Aynı turda elenenler, kendilerini yenen oyuncunun sırasına göre dizilir. {t.third_place ? '3. ve 4. sırayı 3.’lük maçı belirler.' : 'Şampiyona yenilen 3., ikinciye yenilen 4. olur.'}</p></>}
      {t.status === 'bitti' && <section><h2 className="gap">Oyuncu puanları</h2><div className="scroll"><table><thead><tr><th>Oyuncu</th><th className="r">Önceki puan</th><th className="r">Değişim</th><th className="r">Yeni puan</th></tr></thead>
        <tbody>{[...b.entries].sort((x, y) => (y.rating_after ?? 0) - (x.rating_after ?? 0)).map((e) => { const d = e.rating_after! - e.rating_before!; return <tr key={e.player_id}><th scope="row">{nameOf(model, e.player_id)}</th><td className="r">{e.rating_before}</td><td className="r">{d > 0 ? `+${d}` : d < 0 ? `−${-d}` : '0'}</td><td className="r"><b>{e.rating_after}</b></td></tr>; })}</tbody></table></div></section>}
      {ask && <Dialog title={ask === 'bitir' ? 'Turnuva bitirilsin mi?' : 'Turnuva yeniden açılsın mı?'} onClose={() => setAsk(null)}>
        <p>{ask === 'bitir' ? 'Skorlar kilitlenir ve oyuncu puanları güncellenir.' : 'Bu turnuvanın puan değişiklikleri geri alınır ve skorlar yeniden düzenlenebilir.'}</p><Alert>{a.error}</Alert>
        <div className="between"><button className="link" onClick={() => setAsk(null)}>Vazgeç</button><button className="primary" disabled={a.busy} onClick={ask === 'bitir' ? finish : () => a.run(async () => { await store.reopen(t.id); await reload(); setAsk(null); })}>{ask === 'bitir' ? 'Bitir' : 'Yeniden aç'}</button></div></Dialog>}
    </>
  );
}
