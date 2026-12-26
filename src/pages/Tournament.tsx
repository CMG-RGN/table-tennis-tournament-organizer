import { useMemo, useState } from 'react';
import { NavLink, Navigate, useParams, Link } from 'react-router-dom';
import { store } from '../data/store';
import { useAction, useLive, useUser } from '../hooks';
import { buildModel, type Model } from '../lib/model';
import { computeRatings } from '../lib/rating';
import { today } from '../lib/dates';
import type { Bundle, Match, Row } from '../lib/types';
import { Bracket } from '../components/Bracket';
import { MatchBox, ScoreDialog, nameOf, type Ctx } from '../components/match';
import TournamentDate from '../components/TournamentDate';
import { Alert, Dialog, Loading } from '../components/ui';
import Groups from './Groups';
import Participants from './Participants';
import { Settings, Withdraw } from './TournamentTools';

export default function TournamentPage() {
  const { id = '', tab = 'yapi' } = useParams();
  const { data, error, reload } = useLive(() => store.bundle(id), [id]);
  const { user } = useUser();
  const [openKey, setOpenKey] = useState<string | null>(null);
  const model = useMemo(() => (data ? buildModel(data) : null), [data]);
  if (data === undefined) return <Loading error={error} />;
  if (!data || !model) return <><h1>Turnuva bulunamadı</h1><p>Bağlantı hatalı olabilir veya turnuva silinmiş olabilir. <Link to="/">Turnuvalara dön</Link></p></>;
  const t = data.tournament, editor = !!user?.editor;
  if (tab === 'gruplar') return t.type === 'groups' ? <Groups b={data} model={model} editor={editor} reload={reload} /> : <Navigate to={`/turnuva/${id}/katilimcilar`} replace />;
  if (tab === 'katilimcilar') return t.type === 'round_robin' ? <Participants b={data} model={model} editor={editor} reload={reload} /> : <Navigate to={`/turnuva/${id}/gruplar`} replace />;
  if (t.status === 'draft') return <><h1>{t.name}</h1><p>Bu turnuva henüz başlamadı. <Link to={`/turnuva/${id}/gruplar`}>Gruplara bak</Link></p></>;
  const c: Ctx = { t, model, canEdit: editor && !model.problem, editor, open: (m) => setOpenKey(m.key), date: <TournamentDate t={t} editor={editor} onSaved={reload} /> };
  const open = openKey ? model.matches.find((m) => m.key === openKey) : null;
  return (
    <>
      <Alert>{error && `Güncel skorlar alınamadı: ${error}`}</Alert>
      <nav className="tabs mobile-tabs"><NavLink to={`/turnuva/${id}/yapi`}>Turnuva yapısı</NavLink><NavLink to={`/turnuva/${id}/masalar`}>Masalar</NavLink><NavLink to={`/turnuva/${id}/sonuclar`}>Sonuçlar</NavLink></nav>
      {model.problem && <Alert>{model.problem} {editor && <Link to={`/turnuva/${id}/${t.type === 'groups' ? 'gruplar' : 'katilimcilar'}`}>Düzelt</Link>}</Alert>}
      {editor && t.status === 'active' && model.allDone && tab !== 'sonuclar' && <p className="note">Tüm maçlar oynandı. <Link to={`/turnuva/${id}/sonuclar`}>Sonuçlara gidip turnuvayı bitirin</Link>, oyuncu puanları o zaman güncellenir.</p>}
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
  const [view, setView] = useState<'group' | 'main' | 'consolation'>(groupsDone ? 'main' : 'group');
  const a = useAction();
  const [tool, setTool] = useState<'settings' | 'withdraw' | null>(null);
  const open = c.editor && t.status === 'active';
  const tools = <>
    {open && <div className="tools">
      {!model.played && <Link className="link" to={`/turnuva/${t.id}/${t.type === 'groups' ? 'gruplar' : 'katilimcilar'}`}>{t.type === 'groups' ? 'Grupları düzenle' : 'Oyuncuları düzenle'}</Link>}
      <button className="link" onClick={() => setTool('settings')}>Ayarlar</button>
      {c.canEdit && !model.allDone && <button className="link" onClick={() => setTool('withdraw')}>Oyuncu çekildi</button>}</div>}
    {tool === 'settings' && <Settings c={c} onClose={() => setTool(null)} onSaved={reload} />}
    {tool === 'withdraw' && <Withdraw c={c} onClose={() => setTool(null)} onSaved={reload} />}</>;
  const resting = (r: Match[]) => model.seeds.map((e) => e.player_id).filter((p) => !r.some((m) => m.p1 === p || m.p2 === p)).map((p) => nameOf(model, p)).join(', ');
  if (t.type === 'round_robin') return (
    <>
      <h1>{t.name}</h1><p className="lead">{c.date}. Herkes herkesle, {model.seeds.length} oyuncu, {t.tables} masa. {head(c)}</p>{tools}
      <div className="rr">{model.rounds.map((r, i) => <section key={i}><h2>{i + 1}. tur</h2>{r.map((m) => <MatchBox key={m.key} m={m} c={c} />)}{resting(r) && <p className="muted">Dinlenen: {resting(r)}</p>}</section>)}</div>
      <h2 className="gap">Karşılaşma tablosu</h2><Matrix c={c} />
    </>);
  const b = view === 'main' ? model.main : model.cons;
  const field = view === 'main' ? 'third_place' : 'third_place_cons', third = t[field];
  return (
    <>
      <div className="between head"><div><h1>{t.name}</h1><p className="lead">{c.date}. {head(c)}</p>{tools}</div>
        <div className="tabs" role="group" aria-label="Aşama">{([['group', 'Grup aşaması'], ['main', 'Ana tablo'], ['consolation', 'Teselli tablosu']] as const).map(([k, l]) => <button key={k} aria-pressed={view === k} onClick={() => setView(k)}>{l}</button>)}</div></div>
      {view === 'group' ? <>
        <div className="groups">{model.groups.map((g) => (
          <section key={g.no} className="panel"><div className="between"><h2>{g.name}</h2><b className="muted">Masa {g.table + 1}{g.done ? ', tamamlandı' : ''}</b></div>
            <StandingTable rows={g.rows} model={model} top={g.rows.some((r) => r.played) ? 2 : 0} />
            <div className="two">{g.matches.map((m, i) => <MatchBox key={m.key} m={m} c={c} meta={`${i + 1}. maç`} />)}</div>
            {g.done && <TieNotes ties={g.ties} model={model} />}</section>))}</div>
        <p className="muted">O: oynadığı maç, G: galibiyet, M: mağlubiyet. Mavi satırlar ana tabloya, diğerleri teselli tablosuna gider.</p>
      </> : b && <>
        <div className="card row">
          <label className="check"><input type="checkbox" checked={b.canThird && third} disabled={!c.canEdit || a.busy || b.thirdLocked || !b.canThird} onChange={() => a.run(async () => { await store.updateTournament(t.id, { [field]: !third }); await reload(); })} /><span><b>{view === 'main' ? 'Ana tabloda' : 'Tesellide'} 3.’lük maçı oynansın</b>{!b.canThird ? 'Bu tabloda 3.’lük maçı için yeterli oyuncu yok.' : b.thirdLocked && t.status !== 'finished' ? 'Maç oynandı. Değiştirmek için önce 3.’lük maçının skorunu silin.' : third ? '3. ve 4. sırayı bu maç belirler.' : 'Kapalıyken şampiyona yenilen 3., ikinciye yenilen 4. olur.'}</span></label>
          <span className="muted">{groupsDone ? 'Sonraki turu oynanmış maçların skoru kilitlenir.' : 'Oyuncular grup maçları bitince yerleşir.'}</span></div>
        <Alert>{a.error}</Alert>
        <section className="panel" key={view}><h2>{view === 'main' ? 'Ana tablo' : 'Teselli tablosu'}</h2><p className="muted">{view === 'main' ? 'Gruplarını 1. ve 2. bitirenler' : 'Gruplarını 3., 4. ve 5. bitirenler'}</p><Bracket b={b} c={c} /></section>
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

const sign = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');
function TieNotes({ ties, model }: { ties: Model['ties']; model: Model }) {
  const rule = model.tieRule;
  if (!ties.length) return null;
  const text = (x: Model['ties'][number]) => {
    const names = x.ids.map((id) => nameOf(model, id)).join(', ');
    if (x.ids.length === 2) return `${names}: puanları eşit, aralarındaki maçı kazanan üstte.`;
    const value = (id: string) => (rule === 1 ? x.sets[id].won : x.sets[id].won - x.sets[id].lost), kinds = new Set(x.ids.map(value)).size;
    const list = x.ids.map((id) => `${nameOf(model, id)} ${rule === 1 ? x.sets[id].won : `${sign(value(id))} (${x.sets[id].won}–${x.sets[id].lost})`}`).join(', ');
    return `${names}: puanları eşit. Aralarındaki maçlarda ${rule === 1 ? 'kazandıkları set' : 'set averajı (kazanılan − kaybedilen)'}: ${list}.`
      + (x.draw ? ' Averajları da eşit olduğu için kura çekildi.' : kinds === 1 ? ' Averajlar eşit, tüm maçlardaki set averajına bakıldı.' : kinds < x.ids.length ? ' Averajı eşit olanların sırasını kendi aralarındaki maç belirledi.' : '');
  };
  return <div className="ties"><h3>Eşitlik nasıl bozuldu?</h3>{ties.map((x, i) => <p key={i}>{text(x)}</p>)}</div>;
}

function Tables({ c }: { c: Ctx }) {
  const { model, t } = c;
  const cell = (m: Match | null) => m && (
    <div className="between"><div><small className="muted">{m.title}</small><div><b>{nameOf(model, m.p1, m.l1)} – {nameOf(model, m.p2, m.l2)}</b></div></div>
      <div className="act">{m.live && <b className="now">Oynanıyor</b>}{m.next && <span className="muted">Sırada</span>}
        {m.score ? (c.canEdit ? <button className="link score" aria-label={`${nameOf(model, m.p1)} – ${nameOf(model, m.p2)} skorunu düzenle`} onClick={() => c.open(m)}>{m.score.s1}–{m.score.s2}</button> : <b className="big">{m.score.s1}–{m.score.s2}</b>)
          : c.canEdit && m.p1 && m.p2 && <button className="link" onClick={() => c.open(m)}>Skor gir</button>}</div></div>);
  return (
    <>
      <h1>Masa programı</h1><p className="lead">{t.name}, {c.date}. {head(c)} {t.type === 'round_robin' ? 'Turlar sırayla oynanır: önceki turun bütün maçları başlamadan yeni tur başlamaz.' : 'Bir masadaki maç bitince o masanın sıradaki maçı başlar.'}</p>
      <div className="scroll"><table className="tables" style={{ minWidth: 70 + t.tables * 270 }}><thead><tr><th style={{ width: 60 }}>Sıra</th>{Array.from({ length: t.tables }, (_, i) => <th key={i}>Masa {i + 1}</th>)}</tr></thead>
        <tbody>{model.grid.map((r, i) => <tr key={i}><td>{i + 1}</td>{r.map((m, j) => <td key={j} className={m?.live ? 'livecell' : ''}>{cell(m)}</td>)}</tr>)}</tbody></table></div>
    </>
  );
}

function Results({ c, b, reload }: { c: Ctx; b: Bundle; reload: () => Promise<void> }) {
  const { model, t } = c;
  const [ask, setAsk] = useState<'finish' | 'reopen' | null>(null);
  const a = useAction();
  const finish = () => a.run(async () => {
    const now = new Map(b.entries.map((e) => [e.player_id, model.player.get(e.player_id)!.rating]));
    await store.finish(t.id, computeRatings(now, model.matches.map((m) => ({ winner: m.winner!, loser: m.loser! }))), b.scores);
    await reload(); setAsk(null);
  });
  const ranking = (title: string, x: Model['main']) => x && <section><h2>{title}</h2>{!x.ranking ? <p className="card muted">Sıralama, son maç oynanınca belli olur.</p> :
    <div className="scroll"><table><thead><tr><th>Sıra</th><th>Oyuncu</th><th>Ulaştığı tur</th><th>Yenildiği oyuncu</th></tr></thead><tbody>{x.ranking.map((r) => <tr key={r.id} className={r.rank === 1 ? 'hl' : ''}><td>{r.rank}</td><th scope="row">{nameOf(model, r.id)}</th><td>{r.reached}</td><td>{nameOf(model, r.lostTo)}</td></tr>)}</tbody></table></div>}<p className="muted under">{x.third ? '3. ve 4. sırayı 3.’lük maçı belirler.' : x.rounds.length > 1 ? 'Şampiyona yenilen 3., ikinciye yenilen 4. olur.' : ''}</p></section>;
  return (
    <>
      <div className="between head"><div><h1>Sonuçlar</h1><p className="lead">{t.name}, {c.date}. {t.status === 'finished' ? 'Turnuva tamamlandı.' : head(c)}</p></div>
        {c.canEdit && t.status === 'active' && model.allDone && <button className="primary big" onClick={() => setAsk('finish')}>Turnuvayı bitir</button>}
        {c.canEdit && t.status === 'finished' && <button className="link" onClick={() => setAsk('reopen')}>Turnuvayı yeniden aç</button>}</div>
      {c.canEdit && t.status === 'active' && model.allDone && <p className="note">Tüm maçlar oynandı. {t.played_on > today() ? 'Turnuva tarihi ileri bir gün; bitirmeden önce tarihi düzeltin.' : 'Oyuncu puanlarının güncellenmesi için turnuvayı bitirin.'}</p>}
      {t.type === 'round_robin' ? <><StandingTable rows={model.rows} model={model} top={model.allDone ? 1 : 0} />{model.allDone && <TieNotes ties={model.ties} model={model} />}</>
        : <><div className="groups">{ranking('Ana tablo sıralaması', model.main)}{ranking('Teselli sıralaması', model.cons)}</div>
          <p className="muted">Aynı turda elenenler, kendilerini yenen oyuncunun sırasına göre dizilir.</p></>}
      {t.status === 'finished' && <section><h2 className="gap">Oyuncu puanları</h2><div className="scroll"><table><thead><tr><th>Oyuncu</th><th className="r">Önceki puan</th><th className="r">Değişim</th><th className="r">Yeni puan</th></tr></thead>
        <tbody>{[...b.entries].sort((x, y) => (y.rating_after ?? 0) - (x.rating_after ?? 0)).map((e) => { const d = e.rating_after! - e.rating_before!; return <tr key={e.player_id}><th scope="row"><Link to={`/oyuncular/${e.player_id}`}>{nameOf(model, e.player_id)}</Link></th><td className="r">{e.rating_before}</td><td className="r">{d > 0 ? `+${d}` : d < 0 ? `−${-d}` : '0'}</td><td className="r"><b>{e.rating_after}</b></td></tr>; })}</tbody></table></div></section>}
      {ask && <Dialog title={ask === 'finish' ? 'Turnuva bitirilsin mi?' : 'Turnuva yeniden açılsın mı?'} onClose={() => setAsk(null)}>
        <p>{ask === 'finish' ? 'Skorlar kilitlenir ve oyuncu puanları güncellenir.' : 'Bu turnuvanın puan değişiklikleri geri alınır ve skorlar yeniden düzenlenebilir.'}</p><Alert>{a.error}</Alert>
        <div className="between"><button className="link" onClick={() => setAsk(null)}>Vazgeç</button><button className="primary" disabled={a.busy} onClick={ask === 'finish' ? finish : () => a.run(async () => { await store.reopen(t.id); await reload(); setAsk(null); })}>{ask === 'finish' ? 'Bitir' : 'Yeniden aç'}</button></div></Dialog>}
    </>
  );
}
