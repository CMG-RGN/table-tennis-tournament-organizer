import { Link } from 'react-router-dom';
import { store } from '../data/store';
import { useAction } from '../hooks';
import type { Model } from '../lib/model';
import type { Bundle } from '../lib/types';
import { nameOf } from '../components/match';
import Details from '../components/Details';
import { Alert } from '../components/ui';

/** Round robin: add and remove players until the first score is entered. */
export default function Participants({ b, model, editor, reload }: { b: Bundle; model: Model; editor: boolean; reload: () => Promise<void> }) {
  const t = b.tournament, a = useAction();
  const can = editor && !b.scores.length && t.status !== 'finished';
  const change = (f: () => Promise<void>) => a.run(async () => { await f(); await reload(); });
  const outside = b.players.filter((p) => !model.seedOf.has(p.id)).sort((x, y) => x.name.localeCompare(y.name, 'tr'));
  return (
    <>
      <h1>Oyuncuları düzenle</h1><Details t={t} groups={model.groups.length} players={model.seeds.length} editor={editor} onSaved={reload} name /><p className="muted lead">{can ? 'İlk skor girilene kadar oyuncu ekleyip çıkarabilirsiniz.' : 'Skor girildikten sonra oyuncular değiştirilemez.'}</p>
      <Alert>{a.error}</Alert>
      <section className="card" style={{ maxWidth: 560 }}>
        <ol className="ranked">{model.seeds.map((e, i) => { const name = nameOf(model, e.player_id); return (
          <li key={e.player_id}><b className="blue num">{i + 1}</b><span className="who">{name}</span><span>{e.rating_seed}</span>
            {can && <button className="x" disabled={a.busy || model.seeds.length <= 2} aria-label={`${name} oyuncusunu çıkar`} onClick={() => change(() => store.removeEntry(t.id, e.player_id))}>×</button>}</li>); })}</ol>
        {can && <label>Oyuncu ekle<select value="" disabled={a.busy} onChange={(e) => { const p = b.players.find((x) => x.id === e.target.value); if (p) void change(() => store.putEntries(t.id, [{ player_id: p.id, rating_seed: p.rating, group_no: null }])); }}>
          <option value="">Kayıtlı oyunculardan seçin</option>{outside.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.rating})</option>)}</select></label>}
      </section>
      <div className="end" style={{ justifyContent: 'flex-start' }}><Link className="primary" to={`/turnuva/${t.id}/yapi`}>Turnuva yapısına dön</Link></div>
    </>
  );
}
