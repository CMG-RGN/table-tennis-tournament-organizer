import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { store } from '../data/store';
import { useAction, useLive } from '../hooks';
import { groupOptions, letter, snakeGroup } from '../lib/groups';
import { formatDate, isDate, today } from '../lib/dates';
import { matches } from '../lib/search';
import type { TType } from '../lib/types';
import { Alert, Loading, NewPlayer } from '../components/ui';

export default function Create() {
  const { data, error } = useLive(() => store.players(), []);
  const [sel, setSel] = useState<Set<string>>(new Set()), [q, setQ] = useState('');
  const [name, setName] = useState(''), [date, setDate] = useState(today), [tables, setTables] = useState(2), [type, setType] = useState<TType>('groups');
  const [count, setCount] = useState(0), [third, setThird] = useState(false), [thirdCons, setThirdCons] = useState(false);
  const a = useAction(), go = useNavigate();
  if (!data) return <Loading error={error} />;
  const toggle = (id: string) => setSel((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const picked = data.filter((p) => sel.has(p.id)).sort((x, y) => y.rating - x.rating || x.name.localeCompare(y.name, 'tr'));
  const n = picked.length, options = groupOptions(n), chosen = options.find((o) => o.count === count) ?? options.at(-1);
  const consOk = !!chosen && n - 2 * chosen.count >= 4; // consolation needs 4 players for semi-finals
  const create = () => a.run(async () => {
    if (!name.trim()) throw new Error('Turnuva adını yazın.');
    if (!isDate(date)) throw new Error('Geçerli bir turnuva tarihi seçin.');
    if (type === 'groups' && !chosen) throw new Error('Gruplu turnuva için en az 6 oyuncu seçin.');
    if (n < 2) throw new Error('En az 2 oyuncu seçin.');
    const id = await store.createTournament(
      { name: name.trim(), type, tables, played_on: date, third_place: type === 'groups' && third, third_place_cons: type === 'groups' && thirdCons && consOk, status: type === 'groups' ? 'draft' : 'active' },
      picked.map((p, i) => ({ player_id: p.id, rating_seed: p.rating, group_no: type === 'groups' ? snakeGroup(i, chosen!.count) : null })));
    go(`/turnuva/${id}/${type === 'groups' ? 'gruplar' : 'yapi'}`);
  });
  return (
    <>
      <h1>Yeni turnuva</h1>
      <div className="cols create">
        <section className="card">
          <h2>Kayıtlı oyuncular</h2>
          <input type="search" aria-label="Oyuncu ara" placeholder="Oyuncu ara" value={q} onChange={(e) => setQ(e.target.value)} />
          <div className="picker">{data.filter((p) => matches(p.name, q)).map((p) => (
            <label key={p.id}><input type="checkbox" checked={sel.has(p.id)} onChange={() => toggle(p.id)} /><span className="who">{p.name}</span><span className="muted">{p.rating}</span></label>))}
            {!data.length && <p className="muted" style={{ padding: 12 }}>Henüz kayıtlı oyuncu yok. Aşağıdan ekleyin.</p>}</div>
          <h3>Yeni oyuncu kaydet</h3>
          <NewPlayer onAdded={(p) => setSel((s) => new Set(s).add(p.id))} />
        </section>
        <section className="card">
          <div className="between"><h2>Seçilenler</h2><b className="blue">{n} oyuncu</b></div>
          {!n && <p className="muted">Listeden oyuncu seçin. Burada puan sırasıyla görünürler.</p>}
          <ol className="ranked">{picked.map((p, i) => (
            <li key={p.id}><b className="blue num">{i + 1}</b><span className="who">{p.name}</span><span>{p.rating}</span><button className="x" aria-label={`${p.name} oyuncusunu çıkar`} onClick={() => toggle(p.id)}>×</button></li>))}</ol>
        </section>
        <section className="card">
          <label>Turnuva adı<input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} /></label>
          <label>Tarih<input type="date" value={date} min="2000-01-01" max="2100-12-31" onChange={(e) => setDate(e.target.value)} />{isDate(date) && <span className="muted hint">{formatDate(date)}</span>}</label>
          <div className="field"><b id="masa-l">Masa sayısı</b><div className="stepper">
            <button aria-label="Masa azalt" onClick={() => setTables(Math.max(1, tables - 1))}>−</button><output aria-labelledby="masa-l">{tables}</output><button aria-label="Masa artır" onClick={() => setTables(Math.min(50, tables + 1))}>+</button></div></div>
          <fieldset><legend>Turnuva türü</legend>
            <label className={'choice' + (type === 'round_robin' ? ' on' : '')}><input type="radio" name="type" checked={type === 'round_robin'} onChange={() => setType('round_robin')} /><span><b>Herkes herkesle</b>Her oyuncu diğerleriyle bir maç yapar. Toplam {(n * (n - 1)) / 2} maç.</span></label>
            <label className={'choice' + (type === 'groups' ? ' on' : '')}><input type="radio" name="type" checked={type === 'groups'} onChange={() => setType('groups')} /><span><b>Gruplu turnuva</b>Önce grup maçları, ardından ana tablo ve teselli elemeleri.</span></label>
          </fieldset>
          {type === 'round_robin' && n > 1 && tables > Math.floor(n / 2) && <p className="note">Aynı anda en fazla {Math.floor(n / 2)} maç oynanabilir, {tables - Math.floor(n / 2)} masa boş kalır.</p>}
          {type === 'groups' && <>
            <div className="field"><b>Grup dağılımı</b>
              <span className="muted">{chosen ? 'Oyuncular puan sırasına göre S düzeninde dağıtılır.' : 'Gruplu turnuva için en az 6 oyuncu seçin.'}</span>
              <div className="options">{options.map((o) => (
                <button key={o.count} aria-pressed={o === chosen} onClick={() => setCount(o.count)}>
                  <span className="between"><b>{o.count} grup</b><span>{o.matches} maç</span></span>
                  <span className="bars">{o.sizes.map((s, i) => <span key={i}><span className="dots">{Array.from({ length: s }, (_, j) => <i key={j} />)}</span>{letter(i)}</span>)}</span>
                  <b>{o.sizes.join(' + ')} oyuncu</b>
                </button>))}</div></div>
            {chosen && tables > chosen.count && <p className="note">Her grup tek masada oynadığı için grup aşamasında {tables - chosen.count} masa boş kalır.</p>}
            <fieldset><legend>3.’lük maçı</legend>
              <label className="check"><input type="checkbox" checked={third} onChange={() => setThird(!third)} /><span><b>Ana tabloda oynansın</b></span></label>
              <label className="check"><input type="checkbox" checked={thirdCons && consOk} disabled={!consOk} onChange={() => setThirdCons(!thirdCons)} /><span><b>Teselli tablosunda oynansın</b>{chosen && !consOk && 'Tesellide en az 4 oyuncu olmalı.'}</span></label>
              <span className="muted">Bu seçimler turnuva sırasında değiştirilebilir.</span></fieldset>
          </>}
          <div className="cta"><Alert>{a.error}</Alert><span>{n} oyuncu{type === 'groups' && chosen && `, ${chosen.count} grup`}</span>
            <button className="primary" disabled={a.busy} onClick={create}>{type === 'groups' ? 'Grupları oluştur' : 'Turnuvayı başlat'}</button></div>
        </section>
      </div>
    </>
  );
}
