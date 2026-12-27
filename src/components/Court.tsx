import type { Match } from '../lib/types';
import { nameOf, type Ctx } from './match';

/** One box per table with the match being played on it. */
export default function Courts({ c }: { c: Ctx }) {
  const { model } = c;
  if (c.t.status !== 'active' || model.problem || model.allDone) return null;
  const upcoming = model.matches.find((m) => m.next);
  const why = !model.matches.some((m) => m.planned && !m.score) ? 'Sırada maç kalmadı' : 'Sıradaki maç için bekliyor';
  return (
    <section className="courts" aria-label="Şu an oynanan maçlar">
      <div>{model.live.map((m, i) => (m ? <Court key={m.key} m={m} c={c} table={i} /> : (
        <div key={i} className="court idle"><span className="court-head"><b>Masa {i + 1}</b></span><span>{why}</span></div>)))}</div>
      {upcoming && <p className="upcoming">Boşalan ilk masaya: <b>{nameOf(model, upcoming.p1, upcoming.l1)} – {nameOf(model, upcoming.p2, upcoming.l2)}</b></p>}
    </section>
  );
}

function Court({ m, c, table }: { m: Match; c: Ctx; table: number }) {
  const names = [nameOf(c.model, m.p1, m.l1), nameOf(c.model, m.p2, m.l2)];
  const box = <><span className="court-head"><b>Masa {table + 1}</b><span className="who">{m.title}</span>{c.canEdit && <span className="blue">Skor gir</span>}</span>
    <span className="pair"><b>{names[0]}</b><span>–</span><b>{names[1]}</b></span></>;
  return c.canEdit ? <button className="court" aria-label={`Masa ${table + 1}: ${names.join(' – ')}, skor gir`} onClick={() => c.open(m)}>{box}</button> : <div className="court">{box}</div>;
}
