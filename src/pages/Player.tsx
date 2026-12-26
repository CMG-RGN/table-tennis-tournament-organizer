import { Link, useParams } from 'react-router-dom';
import RatingChart from '../components/RatingChart';
import { Loading } from '../components/ui';
import { store } from '../data/store';
import { useLive } from '../hooks';
import { formatDay } from '../lib/dates';
import { toPoints, type Point } from '../lib/history';

const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');

export default function PlayerPage() {
  const { id = '' } = useParams();
  const { data, error } = useLive(async () => {
    const [players, tournaments, history] = await Promise.all([store.players(), store.tournaments(), store.history(id)]);
    return { players, names: new Map(tournaments.map((t) => [t.id, t.name])), points: toPoints(history) };
  }, [id]);
  if (!data) return <Loading error={error} />;
  const rank = data.players.findIndex((p) => p.id === id), p = data.players[rank];
  if (!p) return <><h1>Oyuncu bulunamadı</h1><p><Link to="/oyuncular">Oyunculara dön</Link></p></>;
  const { points } = data;
  const event = (x: Point) => (x.kind === 'tournament' ? data.names.get(x.tournament_id!) ?? 'Turnuva' : x.kind === 'start' ? 'İlk kayıt' : 'Elle düzeltme');
  const stats: [string, string | number][] = [['Puan', p.rating], ['Sıralama', `${rank + 1} / ${data.players.length}`], ['En yüksek puan', Math.max(p.rating, ...points.map((x) => x.rating))],
    ['Maç', p.matches], ['Galibiyet', p.matches ? `${p.wins} (%${Math.round((p.wins / p.matches) * 100)})` : 0]];
  return (
    <>
      <p className="back"><Link to="/oyuncular">Tüm oyuncular</Link></p>
      <h1>{p.name}</h1>
      <dl className="stats">{stats.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      <section className="card"><h2>Puan geçmişi</h2>
        {points.length ? <RatingChart points={points} label={event} name={p.name} /> : <p className="muted">Henüz kayıtlı puan yok.</p>}
        {points.length === 1 && <p className="muted">Oyuncu bir turnuva bitirdiğinde grafik çizgiye dönüşür.</p>}</section>
      {points.length > 0 && <><h2 className="gap">Tüm değişiklikler</h2>
        <div className="scroll"><table><thead><tr><th>Tarih</th><th>Olay</th><th className="r">Değişim</th><th className="r">Puan</th></tr></thead>
          <tbody>{[...points].reverse().map((x) => <tr key={x.id}><td>{formatDay(Math.floor(x.x))}</td><th scope="row">{x.tournament_id ? <Link to={`/turnuva/${x.tournament_id}/sonuclar`}>{event(x)}</Link> : event(x)}</th>
            <td className="r">{x.change === null ? '' : signed(x.change)}</td><td className="r"><b>{x.rating}</b></td></tr>)}</tbody></table></div></>}
    </>
  );
}
