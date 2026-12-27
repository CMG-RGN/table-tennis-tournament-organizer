import { useMemo, useState } from 'react';
import { Link, NavLink, Navigate, useParams } from 'react-router-dom';
import { Bracket } from '../components/Bracket';
import Courts from '../components/Court';
import { MatchBox, ScoreDialog, nameOf, type Ctx } from '../components/match';
import Details from '../components/Details';
import { Alert, Loading, Segments, signed } from '../components/ui';
import { store } from '../data/store';
import { useAction, useLive, useNarrow, useUser } from '../hooks';
import { today } from '../lib/dates';
import { buildModel, type Model } from '../lib/model';
import type { Bundle, Match, Row } from '../lib/types';
import Groups from './Groups';
import Participants from './Participants';
import { FinishDialog, Settings, Withdraw } from './TournamentTools';

export default function TournamentPage() {
  const { id = '', tab = 'yapi' } = useParams();
  const { data, error, reload } = useLive(() => store.bundle(id), [id]);
  const { user } = useUser();
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [tool, setTool] = useState<'settings' | 'withdraw' | 'finish' | null>(null);
  const model = useMemo(() => (data ? buildModel(data) : null), [data]);
  if (data === undefined) return <Loading error={error} />;
  if (!data || !model) return <><h1>Turnuva bulunamadı</h1><p>Bağlantı hatalı olabilir veya turnuva silinmiş olabilir. <Link to="/">Turnuvalara dön</Link></p></>;
  const t = data.tournament, editor = !!user?.editor, people = `/turnuva/${id}/${t.type === 'groups' ? 'gruplar' : 'katilimcilar'}`;
  if (tab === 'gruplar') return t.type === 'groups' ? <Groups b={data} model={model} editor={editor} reload={reload} /> : <Navigate to={people} replace />;
  if (tab === 'katilimcilar') return t.type === 'round_robin' ? <Participants b={data} model={model} editor={editor} reload={reload} /> : <Navigate to={people} replace />;
  if (t.status === 'draft') return <><h1>{t.name}</h1><p>Bu turnuva henüz başlamadı. <Link to={people}>Gruplara bak</Link></p></>;
  const c: Ctx = { t, model, canEdit: editor && !model.problem, editor, open: (m) => setOpenKey(m.key) };
  const open = openKey ? model.matches.find((m) => m.key === openKey) : null;
  const props = { c, onClose: () => setTool(null), onSaved: reload };
  return (
    <>
      <div className="title">
        <h1>{t.name}</h1>
        <Details t={t} groups={model.groups.length} players={model.seeds.length} editor={editor} onSaved={reload} />
        {editor && <div className="tools">
          {t.status === 'active' && <>
            {!model.played && <Link to={people}>{t.type === 'groups' ? 'Grupları düzenle' : 'Oyuncuları düzenle'}</Link>}
            <button onClick={() => setTool('settings')}>Ayarlar</button>
            {c.canEdit && !model.allDone && <button onClick={() => setTool('withdraw')}>Oyuncu çekildi</button>}
            {c.canEdit && model.played > 0 && !model.allDone && <button onClick={() => setTool('finish')}>Erken bitir</button>}</>}
          {t.status === 'finished' && <button onClick={() => setTool('finish')}>Turnuvayı yeniden aç</button>}</div>}
        <div className="progress"><progress max={model.total} value={model.played} aria-label="Oynanan maçlar" /><span>{t.status === 'finished' && !t.ended_early ? 'Tamamlandı' : `${model.played} / ${model.total} maç`}</span></div>
      </div>
      <nav className="tabs" aria-label="Turnuva"><NavLink to={`/turnuva/${id}/yapi`}>Maçlar</NavLink><NavLink to={`/turnuva/${id}/masalar`}>Masalar</NavLink><NavLink to={`/turnuva/${id}/sonuclar`}>Sonuçlar</NavLink></nav>
      <Alert>{error && `Güncel skorlar alınamadı: ${error}`}</Alert>
      {t.ended_early && <p className="note"><b>Bu turnuva erken bitirildi.</b> {model.total - model.played > 0 && `${model.total - model.played} maç oynanmadı. `}{t.rated ? 'Oynanan maçların puanları geçerli.' : 'Bu turnuvanın puanları silindi, skorlar yalnızca bilgi için duruyor.'}</p>}
      {model.problem && <Alert>{model.problem} {editor && <Link to={people}>Düzelt</Link>}</Alert>}
      {c.canEdit && t.status === 'active' && model.allDone && <div className="finish"><p><b>Tüm maçlar oynandı.</b> {t.played_on > today() ? 'Turnuva tarihi ileri bir gün; bitirmeden önce tarihi düzeltin.' : 'Skorları kilitlemek için turnuvayı bitirin.'}</p>
        <button className="primary" onClick={() => setTool('finish')}>Turnuvayı bitir</button></div>}
      {tab !== 'sonuclar' && <Courts c={c} />}
      {tab === 'masalar' ? <Tables c={c} /> : tab === 'sonuclar' ? <Results c={c} b={data} /> : t.type === 'round_robin' ? <Rounds c={c} /> : <Stages c={c} reload={reload} />}
      {open && <ScoreDialog key={open.key} m={open} c={c} onClose={() => setOpenKey(null)} onSaved={reload} />}
      {tool === 'settings' && <Settings {...props} />}{tool === 'withdraw' && <Withdraw {...props} />}{tool === 'finish' && <FinishDialog {...props} b={data} />}
    </>
  );
}

function StandingTable({ rows, model, top = 0 }: { rows: Row[]; model: Model; top?: number }) {
  return <table className="standing"><thead><tr><th>Sıra</th><th>Oyuncu</th><th className="r"><abbr title="Oynadığı maç">O</abbr></th><th className="r"><abbr title="Galibiyet">G</abbr></th><th className="r"><abbr title="Mağlubiyet">M</abbr></th><th className="r">Set</th><th className="r">Puan</th></tr></thead>
    <tbody>{rows.map((r, i) => <tr key={r.id} className={i < top ? 'hl' : ''}><td>{i + 1}</td><th scope="row">{nameOf(model, r.id)}</th><td className="r">{r.played}</td><td className="r">{r.won}</td><td className="r">{r.lost}</td><td className="r">{r.setW}–{r.setL}</td><td className="r"><b>{r.points}</b></td></tr>)}</tbody></table>;
}

function Rounds({ c }: { c: Ctx }) {
  const { model } = c, narrow = useNarrow();
  const resting = (r: Match[]) => model.seeds.map((e) => e.player_id).filter((p) => !r.some((m) => m.p1 === p || m.p2 === p)).map((p) => nameOf(model, p)).join(', ');
  const current = model.rounds.findIndex((r) => r.some((m) => !m.score));
  const body = (r: Match[]) => <>{r.map((m) => <MatchBox key={m.key} m={m} c={c} />)}{resting(r) && <p className="muted">Dinlenen: {resting(r)}</p>}</>;
  const state = (r: Match[]) => { const n = r.filter((m) => m.score).length; return n === r.length ? 'Bitti' : n || r.some((m) => m.live) ? `${n} / ${r.length}` : ''; };
  return (
    <>
      {/* On phones finished and later rounds are folded away. */}
      {narrow ? <div className="stack">{model.rounds.map((r, i) => <details key={`${i}-${i === current}`} className="round" open={i === current || r.some((m) => m.live)}><summary><h2>{i + 1}. tur</h2><span className="muted">{state(r)}</span></summary><div className="stack">{body(r)}</div></details>)}</div>
        : <div className="rr">{model.rounds.map((r, i) => <section key={i}><div className="between"><h2>{i + 1}. tur</h2><span className="muted">{state(r)}</span></div>{body(r)}</section>)}</div>}
      <h2 className="gap">Karşılaşma tablosu</h2><Matrix c={c} />
    </>);
}

function Stages({ c, reload }: { c: Ctx; reload: () => Promise<void> }) {
  const { t, model } = c, a = useAction();
  const groupsDone = model.groups.length > 0 && model.groups.every((g) => g.done);
  const [view, setView] = useState<'group' | 'main' | 'consolation'>(groupsDone ? 'main' : 'group');
  const b = view === 'main' ? model.main : model.cons;
  const field = view === 'main' ? 'third_place' : 'third_place_cons', third = t[field];
  return (
    <>
      <Segments label="Aşama" value={view} options={[['group', 'Gruplar'], ['main', 'Ana tablo'], ['consolation', 'Teselli']]} onChange={setView} />
      {view === 'group' ? <>
        <div className="groups">{model.groups.map((g) => (
          <section key={g.no} className="card"><div className="between"><h2>{g.name}</h2><span className="muted">{g.done ? 'Tamamlandı' : t.status === 'finished' ? 'Tamamlanmadı' : `${g.matches.filter((m) => m.score).length} / ${g.matches.length} maç`}</span></div>
            <StandingTable rows={g.rows} model={model} top={g.done || (t.status === 'active' && g.rows.some((r) => r.played)) ? 2 : 0} />
            <div className="two">{g.matches.map((m, i) => <MatchBox key={m.key} m={m} c={c} meta={`${i + 1}. maç`} />)}</div>
            {g.done && <TieNotes ties={g.ties} model={model} />}</section>))}</div>
        <p className="muted">O: oynadığı maç, G: galibiyet, M: mağlubiyet. Mavi satırlar ana tabloya, diğerleri teselli tablosuna gider.</p>
      </> : b && <section className="card" key={view}>
        <p className="muted">{view === 'main' ? 'Gruplarını 1. ve 2. bitirenler.' : 'Gruplarını 3., 4. ve 5. bitirenler.'} {groupsDone ? 'Sonraki turu oynanmış maçların skoru kilitlenir.' : t.status === 'finished' ? 'Grup maçları bitmediği için oynanmadı.' : 'Oyuncular grup maçları bitince yerleşir.'}</p>
        {b.byes && <p className="muted">{view === 'main' ? 'Turu maçsız geçme hakkı önce, grubunu birinci bitiren ve turnuva başında grubunun en yüksek puanlısı olan oyuncularındır. Yer kalırsa diğer grup birincileri, sonra ikinciler puan sırasına göre geçer.' : 'Turu maçsız geçme hakkı önce grup üçüncülerinindir; aynı sırayı alanlarda puanı yüksek olan önceliklidir. Aynı gruptan oyuncular ilk turda eşleşmesin diye bu sıra değişebilir.'}</p>}
        <label className="check"><input type="checkbox" checked={b.canThird && third} disabled={!c.canEdit || a.busy || b.thirdLocked || !b.canThird} onChange={() => a.run(async () => { await store.updateTournament(t.id, { [field]: !third }); await reload(); })} /><span><b>3.’lük maçı oynansın</b>{!b.canThird ? 'Bu tabloda 3.’lük maçı için yeterli oyuncu yok.' : b.thirdLocked && t.status !== 'finished' ? 'Maç oynandı. Değiştirmek için önce 3.’lük maçının skorunu silin.' : third ? '3. ve 4. sırayı bu maç belirler.' : 'Kapalıyken şampiyona yenilen 3., ikinciye yenilen 4. olur.'}</span></label>
        <Alert>{a.error}</Alert>
        <Bracket b={b} c={c} /></section>}
    </>
  );
}

function Matrix({ c: { model } }: { c: Ctx }) {
  const ids = model.seeds.map((e) => e.player_id), pts = new Map(model.rows.map((r) => [r.id, r.points]));
  const cell = (a: string, b: string) => { const m = model.matches.find((x) => (x.p1 === a && x.p2 === b) || (x.p1 === b && x.p2 === a)); return !m?.score ? '' : m.p1 === a ? `${m.score.s1}–${m.score.s2}` : `${m.score.s2}–${m.score.s1}`; };
  return <div className="scroll"><table className="matrix"><thead><tr><th>Oyuncu</th>{ids.map((x, i) => <th key={x} title={nameOf(model, x)}>{i + 1}</th>)}<th>Puan</th></tr></thead>
    <tbody>{ids.map((a, i) => <tr key={a}><th scope="row">{i + 1}. {nameOf(model, a)}</th>{ids.map((b) => <td key={b} className={a === b ? 'self' : ''}>{a === b ? '' : cell(a, b)}</td>)}<td><b>{pts.get(a)}</b></td></tr>)}</tbody></table></div>;
}

function TieNotes({ ties, model }: { ties: Model['ties']; model: Model }) {
  const rule = model.tieRule;
  if (!ties.length) return null;
  const text = (x: Model['ties'][number]) => {
    const names = x.ids.map((id) => nameOf(model, id)).join(', ');
    if (x.ids.length === 2) return `${names}: puanları eşit, aralarındaki maçı kazanan üstte.`;
    const value = (id: string) => (rule === 1 ? x.sets[id].won : x.sets[id].won - x.sets[id].lost), kinds = new Set(x.ids.map(value)).size;
    const list = x.ids.map((id) => `${nameOf(model, id)} ${rule === 1 ? x.sets[id].won : `${signed(value(id))} (${x.sets[id].won}–${x.sets[id].lost})`}`).join(', ');
    return `${names}: puanları eşit. Aralarındaki maçlarda ${rule === 1 ? 'kazandıkları set' : 'set averajı (kazanılan − kaybedilen)'}: ${list}.`
      + (x.draw ? ' Averajları da eşit olduğu için kura çekildi.' : kinds === 1 ? ' Averajlar eşit, tüm maçlardaki set averajına bakıldı.' : kinds < x.ids.length ? ' Averajı eşit olanların sırasını kendi aralarındaki maç belirledi.' : '');
  };
  return <div className="ties"><h3>Eşitlik nasıl bozuldu?</h3>{ties.map((x, i) => <p key={i}>{text(x)}</p>)}</div>;
}

function Tables({ c }: { c: Ctx }) {
  const { model, t } = c, narrow = useNarrow();
  const [table, setTable] = useState(0);
  const names = Array.from({ length: t.tables }, (_, i) => `Masa ${i + 1}`), shown = Math.min(table, t.tables - 1);
  const cell = (m: Match) => {
    const text = `${nameOf(model, m.p1, m.l1)} – ${nameOf(model, m.p2, m.l2)}`;
    return <div className="cell"><div><small className="muted">{m.title}</small><b>{text}</b>{m.live && <span className="now">Oynanıyor</span>}</div>
      {c.canEdit && m.p1 && m.p2 ? <button className={'link' + (m.score ? ' score' : '')} aria-label={`${text}, ${m.score ? 'skoru düzenle' : 'skor gir'}`} onClick={() => c.open(m)}>{m.score ? `${m.score.s1}–${m.score.s2}` : 'Skor gir'}</button> : m.score && <b className="score">{m.score.s1}–{m.score.s2}</b>}</div>;
  };
  const kind = (m: Match | null) => (m?.live ? 'livecell' : m?.planned ? 'planned' : '');
  return (
    <>
      <h2 className="gap">Masa programı</h2>
      {t.status === 'active' && !model.allDone && <p className="muted lead">{t.type === 'round_robin' ? 'Boşalan masa sıradaki maçı alır, turlar sırayla oynanır.' : 'Boşalan masa, en geride kalan grubun sıradaki maçını alır. Gruplar bitince elemeler aynı şekilde dağıtılır.'} Soluk görünen maçların masası tahminidir.</p>}
      {narrow ? <>{t.tables > 1 && <Segments label="Masa" value={shown} options={names.map((n, i) => [i, n])} onChange={setTable} />}
        <ol className="queue">{model.grid.map((r) => r[shown]).filter((m) => m !== null).map((m) => <li key={m.key} className={kind(m)}>{cell(m)}</li>)}</ol></>
        : <div className="scroll"><table className="tables" style={{ minWidth: 60 + t.tables * 260 }}><thead><tr><th style={{ width: 56 }}>Sıra</th>{names.map((n) => <th key={n}>{n}</th>)}</tr></thead>
          <tbody>{model.grid.map((r, i) => <tr key={i}><td>{i + 1}</td>{r.map((m, j) => <td key={j} className={kind(m)}>{m && cell(m)}</td>)}</tr>)}</tbody></table></div>}
    </>
  );
}

function Results({ c, b }: { c: Ctx; b: Bundle }) {
  const { model, t } = c;
  const winner = (label: string, id: string | null | undefined) => id && <div className="winner"><span>{label}</span><b>{nameOf(model, id)}</b></div>;
  const ranking = (title: string, x: Model['main']) => x && <section><h2>{title}</h2>{!x.ranking ? <p className="card muted">{t.status === 'finished' ? 'Final oynanmadığı için sıralama yok.' : 'Sıralama, son maç oynanınca belli olur.'}</p> : <>
    <table className="ranking"><thead><tr><th>Sıra</th><th>Oyuncu</th><th>Ulaştığı tur</th><th className="wide">Yenildiği oyuncu</th></tr></thead><tbody>{x.ranking.map((r) => <tr key={r.id} className={r.rank === 1 ? 'hl' : ''}><td>{r.rank}</td><th scope="row">{nameOf(model, r.id)}</th><td>{r.reached}</td><td className="wide">{nameOf(model, r.lostTo)}</td></tr>)}</tbody></table>
    <p className="muted">{x.third?.score ? '3. ve 4. sırayı 3.’lük maçı belirledi.' : x.rounds.length > 1 && 'Şampiyona yenilen 3., ikinciye yenilen 4. olur.'}</p></>}</section>;
  const change = new Map<string, number>();
  b.ratings.forEach((r) => change.set(r.player_id, (change.get(r.player_id) ?? 0) + r.change));
  const rated = b.entries.filter((e) => change.has(e.player_id)).sort((x, y) => change.get(y.player_id)! - change.get(x.player_id)!);
  return (
    <>
      {t.type === 'round_robin' ? <>
        {model.allDone && <div className="winners">{winner('Şampiyon', model.rows[0]?.id)}</div>}
        <StandingTable rows={model.rows} model={model} top={model.allDone ? 1 : 0} />{model.allDone && <TieNotes ties={model.ties} model={model} />}</>
        : <>{(model.main?.ranking || model.cons?.ranking) && <div className="winners">{winner('Şampiyon', model.main?.ranking?.[0].id)}{winner('Teselli şampiyonu', model.cons?.ranking?.[0].id)}</div>}
          <div className="groups">{ranking('Ana tablo', model.main)}{ranking('Teselli', model.cons)}</div>
          {t.ended_early && !model.main?.ranking && <><h2 className="gap">Grup sıralamaları</h2><div className="groups">{model.groups.map((g) => <section key={g.no}><h3>{g.name}</h3><StandingTable rows={g.rows} model={model} top={g.done ? 2 : 0} /></section>)}</div></>}
          {(model.main?.ranking || model.cons?.ranking || !t.ended_early) && <p className="muted">Aynı turda elenenler, kendilerini yenen oyuncunun sırasına göre dizilir.</p>}</>}
      {rated.length > 0 && <section><h2 className="gap">Puan değişimleri</h2>
        <table className="ranking"><thead><tr><th>Oyuncu</th><th className="r wide">Turnuva başında</th><th className="r">Değişim</th><th className="r">Güncel puan</th></tr></thead>
          <tbody>{rated.map((e) => { const d = change.get(e.player_id)!; return <tr key={e.player_id}><th scope="row"><Link className="stretch" to={`/oyuncular/${e.player_id}`}>{nameOf(model, e.player_id)}</Link></th><td className="r wide">{e.rating_seed}</td><td className="r"><span className={'delta' + (d > 0 ? ' up' : '')}>{signed(d)}</span></td><td className="r"><b>{model.player.get(e.player_id)?.rating}</b></td></tr>; })}</tbody></table></section>}
    </>
  );
}
