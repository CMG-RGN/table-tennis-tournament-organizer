import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { store } from '../data/store';
import { useAction } from '../hooks';
import { MAX_GROUP, MIN_GROUP, groupOptions, letter, snakeGroup } from '../lib/groups';
import type { Model } from '../lib/model';
import type { Bundle } from '../lib/types';
import { nameOf } from '../components/match';
import Details from '../components/Details';
import { Alert } from '../components/ui';

export default function Groups({ b, model, editor, reload }: { b: Bundle; model: Model; editor: boolean; reload: () => Promise<void> }) {
  const t = b.tournament, a = useAction(), go = useNavigate();
  const [drag, setDrag] = useState<string | null>(null);
  const can = editor && !b.scores.length && t.status !== 'finished';
  const count = model.groups.length;
  const change = (f: () => Promise<void>) => a.run(async () => { await f(); await reload(); });
  const entry = (id: string) => model.seeds.find((e) => e.player_id === id)!;
  const move = (id: string, g: number) => { if (entry(id).group_no !== g) void change(() => store.putEntries(t.id, [{ player_id: id, rating_seed: entry(id).rating_seed, group_no: g }])); };
  const outside = b.players.filter((p) => !model.seedOf.has(p.id)).sort((x, y) => x.name.localeCompare(y.name, 'tr'));
  const smallest = model.groups.reduce((x, g) => (g.ids.length < model.groups[x].ids.length ? g.no : x), 0);
  const bad = !!model.problem;
  const reset = (k = count) => change(() => store.putEntries(t.id, model.seeds.map((e, i) => ({ player_id: e.player_id, rating_seed: e.rating_seed, group_no: snakeGroup(i, k) }))));
  const options = groupOptions(model.seeds.length);
  return (
    <>
      <div className="title"><h1>{editor && can ? 'Grupları düzenle' : 'Gruplar'}</h1><Details t={t} groups={model.groups.length} players={model.seeds.length} editor={editor} onSaved={reload} name /><p className="muted lead">{can ? 'Oyuncular puan sırasına göre S düzeninde dağıtıldı. Listeden seçerek ya da sürükleyerek grup değiştirebilirsiniz.' : b.scores.length ? 'Skor girildikten sonra gruplar değiştirilemez.' : ''}</p>
        {can && <div className="row"><select aria-label="Grup sayısını değiştir" className="auto" disabled={a.busy || !options.length} value="" onChange={(e) => reset(+e.target.value)}><option value="">Grup sayısını değiştir</option>{options.map((o) => <option key={o.count} value={o.count}>{o.count} grup ({o.sizes.join(' + ')})</option>)}</select>
          <button className="secondary" disabled={a.busy || count < 1} onClick={() => reset()}>Puana göre yeniden dağıt</button></div>}</div>
      <Alert>{a.error}</Alert>{model.problem && <Alert>{model.problem}</Alert>}
      <div className="draft">{model.groups.map((g) => (
        <section key={g.no} className="card" onDragOver={(e) => can && e.preventDefault()} onDrop={(e) => { e.preventDefault(); if (drag) move(drag, g.no); setDrag(null); }}>
          <div className="between"><h2>{g.name}</h2><span className="muted">{g.ids.length} oyuncu</span></div>
          {model.seeds.filter((e) => e.group_no === g.no).map((e) => { const name = nameOf(model, e.player_id); return (
            <div key={e.player_id} className="slot" draggable={can && !a.busy} onDragStart={(ev) => { ev.dataTransfer.setData('text/plain', name); setDrag(e.player_id); }}>
              <b className="blue num">{model.seedOf.get(e.player_id)}</b><span className="who"><b>{name}</b><small className="muted">{e.rating_seed} puan</small></span>
              {can && <><select aria-label={`${name} grubu`} disabled={a.busy} value={g.no} onChange={(ev) => move(e.player_id, +ev.target.value)}>{model.groups.map((x) => <option key={x.no} value={x.no}>{letter(x.no)}</option>)}</select>
                <button className="x" disabled={a.busy} aria-label={`${name} oyuncusunu çıkar`} onClick={() => change(() => store.removeEntry(t.id, e.player_id))}>×</button></>}</div>); })}
          {g.ids.length < MIN_GROUP && <b className="now">En az {MIN_GROUP} oyuncu olmalı.</b>}{g.ids.length > MAX_GROUP && <b className="now">En çok {MAX_GROUP} oyuncu olabilir.</b>}
        </section>))}</div>
      {can && <label className="addto">Oyuncu ekle<select value="" disabled={a.busy} onChange={(e) => { const p = b.players.find((x) => x.id === e.target.value); if (p) void change(() => store.putEntries(t.id, [{ player_id: p.id, rating_seed: p.rating, group_no: smallest }])); }}>
        <option value="">Kayıtlı oyunculardan seçin</option>{outside.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.rating})</option>)}</select></label>}
      <h2 className="gap">Masa ataması</h2><p className="muted lead">Tahminidir. Büyük gruplar önce başlar; sıradaki grup, ilk boşalan masaya geçer.</p>
      <div className="scroll"><table><thead><tr><th>Masa</th><th>Gruplar</th><th className="r">Toplam maç</th></tr></thead><tbody>{Array.from({ length: t.tables }, (_, i) => { const gs = model.groups.filter((g) => g.matches[0]?.table === i).sort((x, y) => (x.matches[0]?.row ?? 0) - (y.matches[0]?.row ?? 0)); return (
        <tr key={i}><th scope="row">Masa {i + 1}</th><td>{gs.map((g) => `${g.name} (${g.matches.length} maç)`).join(', sonra ') || 'Grup aşamasında boş'}</td><td className="r">{gs.reduce((s, g) => s + g.matches.length, 0)}</td></tr>); })}</tbody></table></div>
      {editor && t.status === 'draft' && <div className="end"><button className="primary" disabled={bad || a.busy} onClick={async () => { if (await a.run(() => store.updateTournament(t.id, { status: 'active' }))) go(`/turnuva/${t.id}/yapi`); }}>Turnuvayı başlat</button></div>}
      {can && t.status === 'active' && <div className="end"><button className="primary" disabled={bad} onClick={() => go(`/turnuva/${t.id}/yapi`)}>Turnuva yapısına dön</button></div>}
    </>
  );
}
