import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import EditPlayer from '../components/EditPlayer';
import RatingChart from '../components/RatingChart';
import { Loading, signed } from '../components/ui';
import { store } from '../data/store';
import { useLive, useUser } from '../hooks';
import { formatDay } from '../lib/dates';
import { toSteps, type Step } from '../lib/history';

export default function PlayerPage() {
  const { id = '' } = useParams(), go = useNavigate();
  const { user } = useUser();
  const [editing, setEditing] = useState(false);
  const { data, error } = useLive(async () => {
    const [players, tournaments, history] = await Promise.all([store.players(), store.tournaments(), store.history(id)]);
    return { players, tournaments: new Map(tournaments.map((t) => [t.id, t.name])), names: new Map(players.map((p) => [p.id, p.name])), ...toSteps(history) };
  }, [id]);
  if (!data) return <Loading error={error} />;
  const rank = data.players.findIndex((p) => p.id === id), p = data.players[rank];
  if (!p) return <><h1>Oyuncu bulunamadı</h1><p><Link to="/oyuncular">Oyunculara dön</Link></p></>;
  const { steps } = data;
  const event = (s: Step) => (s.tournament ? data.tournaments.get(s.tournament) ?? 'Turnuva' : s.kind === 'start' ? 'İlk kayıt' : 'Elle düzeltme');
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
      {steps.length > 0 && <><h2 className="gap">Tüm değişiklikler</h2>
        <ul className="log">{[...steps].reverse().map((s) => {
          const line = <><span className="who"><b>{event(s)}</b><span className="muted">{formatDay(s.day)}{s.matches.length > 0 && `, ${s.matches.length} maç`}</span></span>
            <span className={'delta' + (s.change > 0 ? ' up' : '')}>{s.kind === 'start' ? '' : signed(s.change)}</span><b className="num">{s.rating}</b></>;
          return <li key={s.id}>{s.matches.length ? <details><summary>{line}</summary>
            <ul>{[...s.matches].reverse().map((m) => <li key={m.id}><span className="who"><Link to={`/oyuncular/${m.opponent_id}`}>{data.names.get(m.opponent_id!) ?? '?'}</Link></span><span className="muted">{m.won ? 'Kazandı' : 'Kaybetti'}</span><span className={'delta' + (m.change > 0 ? ' up' : '')}>{signed(m.change)}</span></li>)}</ul>
            <Link className="link" to={`/turnuva/${s.tournament}/sonuclar`}>Turnuvaya git</Link></details> : <div>{line}</div>}</li>;
        })}</ul></>}
      {editing && <EditPlayer p={p} onClose={() => setEditing(false)} onDeleted={() => go('/oyuncular')} />}
    </>
  );
}
