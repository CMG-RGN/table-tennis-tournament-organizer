import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Dialog, Loading, NewPlayer } from '../components/ui';
import { store } from '../data/store';
import { useLive, useUser } from '../hooks';
import { CHART } from '../lib/rating';
import { matches } from '../lib/search';

export default function Players() {
  const { data, error } = useLive(() => store.players(), []);
  const { user } = useUser();
  const [adding, setAdding] = useState(false), [q, setQ] = useState('');
  const found = data?.map((p, i) => ({ p, rank: i + 1 })).filter((x) => matches(x.p.name, q)) ?? [];
  return (
    <>
      <div className="head"><h1>Oyuncular</h1>{user?.editor && <button className="primary" onClick={() => setAdding(true)}>Yeni oyuncu</button>}</div>
      {!data ? <Loading error={error} /> : !data.length ? <p className="card">Henüz oyuncu yok.{user?.editor && ' “Yeni oyuncu” ile ilk oyuncuyu ekleyin.'}</p> : <>
        <input type="search" className="search" aria-label="Oyuncu ara" placeholder="Oyuncu ara" value={q} onChange={(e) => setQ(e.target.value)} />
        {!found.length ? <p className="card">Bu isimde oyuncu yok.</p> :
          <table className="ranking"><thead><tr><th>Sıra</th><th>Oyuncu</th><th className="r wide">Maç</th><th className="r wide">Galibiyet</th><th className="r">Puan</th></tr></thead>
            <tbody>{found.map(({ p, rank }) => (
              <tr key={p.id}><td>{rank}</td><th scope="row"><Link className="stretch" to={`/oyuncular/${p.id}`}>{p.name}</Link></th><td className="r wide">{p.matches}</td><td className="r wide">{p.matches ? `${p.wins} (%${Math.round((p.wins / p.matches) * 100)})` : 0}</td><td className="r"><b>{p.rating}</b></td></tr>))}</tbody></table>}</>}
      <details className="card gap"><summary>Puan nasıl hesaplanır?</summary>
        <p>ABD Masa Tenisi Federasyonu (USATT) tablosu kullanılır. Puanlar her maçtan sonra güncellenir: kazanan, tablodaki kadar puan alır; kaybeden aynı puanı verir. Set skoru etkilemez.</p>
        <table className="small"><thead><tr><th>Puan farkı</th><th className="r">Favori kazanırsa</th><th className="r">Sürpriz olursa</th></tr></thead>
          <tbody>{CHART.map(([max, a, b], i) => <tr key={i}><td>{i ? CHART[i - 1][0] + 1 : 0}{max === Infinity ? ' ve üstü' : `–${max}`}</td><td className="r">{a}</td><td className="r">{b}</td></tr>)}</tbody></table>
        <p className="muted">Puanı 100’ün altındaki oyuncu bir maçta en çok 3 puan kaybeder.</p></details>
      {adding && <Dialog title="Yeni oyuncu" onClose={() => setAdding(false)}><NewPlayer onAdded={() => setAdding(false)} /></Dialog>}
    </>
  );
}
