import { useState } from 'react';
import { Link } from 'react-router-dom';
import { store } from '../data/store';
import { useAction, useLive, useUser } from '../hooks';
import { matches } from '../lib/search';
import { CHART } from '../lib/rating';
import type { Player } from '../lib/types';
import { Alert, Dialog, Loading, NewPlayer, parseRating } from '../components/ui';

export default function Players() {
  const { data, error } = useLive(() => store.players(), []);
  const { user } = useUser();
  const [edit, setEdit] = useState<Player | null>(null), [q, setQ] = useState('');
  const found = data?.map((p, i) => ({ p, rank: i + 1 })).filter((x) => matches(x.p.name, q)) ?? [];
  return (
    <>
      <h1>Oyuncular</h1><p className="lead">Şimdiye kadar kaydedilen tüm oyuncular, puan sırasıyla. Puan geçmişini görmek için bir oyuncuya tıklayın.</p>
      <div className="cols">
        <div className="grow">
          {!data ? <Loading error={error} /> : !data.length ? <p className="card">Henüz oyuncu yok.{user?.editor ? ' İlk oyuncuyu yandaki formdan ekleyin.' : ''}</p> : (
            <>
            <input type="search" className="search" aria-label="Oyuncu ara" placeholder="Oyuncu ara" value={q} onChange={(e) => setQ(e.target.value)} />
            {!found.length ? <p className="card">Bu isimde oyuncu yok.</p> : <div className="scroll"><table>
              <thead><tr><th>Sıra</th><th>Oyuncu</th><th className="r">Maç</th><th className="r">Galibiyet</th><th className="r">Puan</th>{user?.editor && <th />}</tr></thead>
              <tbody>{found.map(({ p, rank }) => (
                <tr key={p.id}><td>{rank}</td><th scope="row"><Link to={`/oyuncular/${p.id}`}>{p.name}</Link></th><td className="r">{p.matches}</td><td className="r">{p.wins}</td><td className="r"><b>{p.rating}</b></td>
                  {user?.editor && <td className="r"><button className="link" aria-label={`${p.name} düzenle`} onClick={() => setEdit(p)}>Düzenle</button></td>}</tr>))}</tbody>
            </table></div>}</>)}
        </div>
        <div className="aside">
          {user?.editor && <section className="card"><h2>Yeni oyuncu ekle</h2><NewPlayer /></section>}
          <section className="card"><h2>Puan nasıl hesaplanır?</h2>
            <p>ABD Masa Tenisi Federasyonu (USATT) sistemi kullanılır. Kazanan, tablodaki kadar puan alır; kaybeden aynı puanı verir. Set skoru etkilemez.</p>
            <table className="small"><thead><tr><th>Puan farkı</th><th className="r">Favori kazanırsa</th><th className="r">Sürpriz olursa</th></tr></thead>
              <tbody>{CHART.map(([max, a, b], i) => <tr key={i}><td>{i ? CHART[i - 1][0] + 1 : 0}{max === Infinity ? ' ve üstü' : `–${max}`}</td><td className="r">{a}</td><td className="r">{b}</td></tr>)}</tbody></table>
            <p className="muted">Puanlar turnuva bitince güncellenir. Beklenenin çok üstünde oynayanların puanı önce yükseltilir, maçlar sonra buna göre işlenir.</p></section>
        </div>
      </div>
      {edit && <EditPlayer p={edit} onClose={() => setEdit(null)} />}
    </>
  );
}

function EditPlayer({ p, onClose }: { p: Player; onClose: () => void }) {
  const [name, setName] = useState(p.name), [rating, setRating] = useState(String(p.rating)), [sure, setSure] = useState(false);
  const a = useAction();
  const save = async () => { if (await a.run(async () => {
    if (name.trim().length < 2) throw new Error('İsim en az 2 harf olmalı.');
    await store.updatePlayer(p.id, { name: name.trim().replace(/\s+/g, ' '), ...(rating !== String(p.rating) ? { rating: parseRating(rating) } : {}) });
  })) onClose(); };
  return (
    <Dialog title="Oyuncuyu düzenle" onClose={onClose}>
      <label>İsim<input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} /></label>
      <label>Puan<input value={rating} onChange={(e) => setRating(e.target.value)} inputMode="numeric" maxLength={4} /></label>
      <Alert>{a.error}</Alert>
      <div className="between">
        <button className="link danger" disabled={a.busy} onClick={async () => { if (!sure) return setSure(true); if (await a.run(() => store.deletePlayer(p.id))) onClose(); }}>{sure ? 'Emin misiniz? Sil' : 'Oyuncuyu sil'}</button>
        <button className="primary" disabled={a.busy} onClick={save}>Kaydet</button>
      </div>
    </Dialog>
  );
}
