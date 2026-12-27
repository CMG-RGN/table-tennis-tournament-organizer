import type { Match } from '../lib/types';
import { nameOf, type Ctx } from './match';

/** The tables as seen from above, each with the match being played on it. */
export default function Courts({ c }: { c: Ctx }) {
  const { model } = c;
  if (c.t.status !== 'active' || model.problem || model.allDone) return null;
  const upcoming = model.matches.find((m) => m.next);
  const why = !model.matches.some((m) => m.planned && !m.score) ? 'Sırada maç kalmadı' : 'Sıradaki maç için bekliyor';
  return (
    <section className="courts" aria-label="Şu an oynanan maçlar">
      <div>{model.live.map((m, i) => (m ? <Court key={m.key} m={m} c={c} table={i} /> : (
        <div key={i} className="court idle"><div className="court-head"><b>Masa {i + 1}</b><span>Boş</span></div><div className="surface"><span>{why}</span></div></div>)))}</div>
      {upcoming && <p className="upcoming">Boşalan ilk masaya: <b>{nameOf(model, upcoming.p1, upcoming.l1)} – {nameOf(model, upcoming.p2, upcoming.l2)}</b></p>}
    </section>
  );
}

function Court({ m, c, table }: { m: Match; c: Ctx; table: number }) {
  const names = [nameOf(c.model, m.p1, m.l1), nameOf(c.model, m.p2, m.l2)];
  // Long words get smaller letters instead of breaking in the middle.
  const side = (n: string) => <span className={n.split(' ').some((w) => w.length > 11) ? 'long' : ''}>{n}</span>;
  const surface = <>{side(names[0])}<i className="net" />{side(names[1])}<i className="ball" /></>;
  return (
    <div className="court"><div className="court-head"><b>Masa {table + 1}</b><span>{m.title}</span></div>
      {c.canEdit ? <button className="surface" aria-label={`Masa ${table + 1}: ${names.join(' – ')}, skor gir`} onClick={() => c.open(m)}>{surface}</button> : <div className="surface">{surface}</div>}
    </div>
  );
}
