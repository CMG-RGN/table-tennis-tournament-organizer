import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import DeleteHistory from '../components/DeleteHistory';
import EditPlayer from '../components/EditPlayer';
import RatingChart from '../components/RatingChart';
import { Loading, signed } from '../components/ui';
import { store } from '../data/store';
import { useLive, useUser } from '../hooks';
import { formatDay, today } from '../lib/dates';
import { foldHistory, toSteps, type Step } from '../lib/history';

export default function PlayerPage() {
  const { id = '' } = useParams(), go = useNavigate();
  const { user } = useUser();
  const [editing, setEditing] = useState(false), [deleting, setDeleting] = useState(false);
  const { data, error } = useLive(async () => {
    const [players, tournaments, history] = await Promise.all([store.players(), store.tournaments(), store.history(id)]);
    return { players, history, tournaments: new Map(tournaments.map((t) => [t.id, t])), names: new Map(players.map((p) => [p.id, p.name])), ...toSteps(history) };
  }, [id]);
  if (!data) return <Loading error={error} />;
  const rank = data.players.findIndex((p) => p.id === id), p = data.players[rank];
  if (!p) return <><h1>Oyuncu bulunamadı</h1><p><Link to="/oyuncular">Oyunculara dön</Link></p></>;
  const { steps } = data;
  const event = (s: Step) => (s.tournament ? data.tournaments.get(s.tournament)?.name ?? 'Turnuva' : s.kind === 'start' ? 'Başlangıç' : 'Elle düzeltme');
  const preview = (before: string) => {
    const { gone, start } = foldHistory(data.history, before, today(), (x) => { const t = data.tournaments.get(x); return t?.status === 'finished' && t.played_on < before; });
    const tournaments = new Set(gone.map((r) => r.tournament_id).filter(Boolean)).size, manual = gone.filter((r) => r.kind === 'manual').length;
    const running = [...new Set(data.history.map((r) => r.tournament_id))].map((x) => data.tournaments.get(x!)).filter((t) => t && t.status !== 'finished' && t.played_on < before);
    return { empty: !gone.length, text: <>
      {gone.length ? <p>Silinecek: <b>{[tournaments && `${tournaments} turnuvanın puan kaydı`, manual && `${manual} elle düzeltme`].filter(Boolean).join(' ve ')}</b>. Şimdiki puan ({p.rating}) değişmez, geçmiş {start} puanla başlar. Silinen maçlar maç ve galibiyet sayısından düşer.</p> : <p>Bu tarihten önce silinecek kayıt yok.</p>}
      {running.length > 0 && <p className="muted">Devam eden turnuvaların kayıtları silinmez: {running.map((t) => t!.name).join(', ')}.</p>}</> };
  };
  const stats: [string, string | number][] = [['Sıralama', `${rank + 1} / ${data.players.length}`], ['En yüksek puan', Math.max(p.rating, data.best)],
    ['Maç', p.matches], ['Galibiyet', p.matches ? `${p.wins} (%${Math.round((p.wins / p.matches) * 100)})` : 0]];
  return (
    <>
      <p className="back"><Link to="/oyuncular">Tüm oyuncular</Link></p>
      <div className="head"><h1>{p.name}</h1>{user?.editor && <button className="secondary" onClick={() => setEditing(true)}>Düzenle</button>}</div>
      <div className="profile"><p className="rating"><b>{p.rating}</b> puan</p>
        <dl>{stats.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl></div>
      <section className="card"><h2>Puan geçmişi</h2>
        {steps.length ? <RatingChart points={steps} label={event} name={p.name} /> : <p className="muted">Henüz kayıtlı puan yok.</p>}
        {steps.length === 1 && <p className="muted">Oyuncu bir turnuvada oynadığında grafik çizgiye dönüşür.</p>}</section>
      {steps.length > 0 && <><div className="between gap"><h2>Tüm değişiklikler</h2>{user?.admin && <button className="link danger" onClick={() => setDeleting(true)}>Geçmişi sil</button>}</div>
        <ul className="log">{[...steps].reverse().map((s) => {
          const line = <><span className="who"><b>{event(s)}</b><span className="muted">{formatDay(s.day)}{s.matches.length > 0 && `, ${s.matches.length} maç`}</span></span>
            <span className={'delta' + (s.change > 0 ? ' up' : '')}>{s.kind === 'start' ? '' : signed(s.change)}</span><b className="num">{s.rating}</b></>;
          return <li key={s.id}>{s.matches.length ? <details><summary>{line}</summary>
            <ul>{[...s.matches].reverse().map((m) => <li key={m.id}><span className="who"><Link to={`/oyuncular/${m.opponent_id}`}>{data.names.get(m.opponent_id!) ?? '?'}</Link></span><span className="muted">{m.won ? 'Kazandı' : 'Kaybetti'}</span><span className={'delta' + (m.change > 0 ? ' up' : '')}>{signed(m.change)}</span></li>)}</ul>
            <Link className="link" to={`/turnuva/${s.tournament}/sonuclar`}>Turnuvaya git</Link></details> : <div>{line}</div>}</li>;
        })}</ul></>}
      {deleting && <DeleteHistory title={`${p.name}: geçmişi sil`} preview={preview} onDelete={(d) => store.deletePlayerHistory(id, d)} onClose={() => setDeleting(false)} />}
      {editing && <EditPlayer p={p} onClose={() => setEditing(false)} onDeleted={() => go('/oyuncular')} />}
    </>
  );
}
