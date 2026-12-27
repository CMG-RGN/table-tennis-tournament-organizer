import { useState } from 'react';
import { useNarrow } from '../hooks';
import type { BracketView } from '../lib/model';
import { MatchBox, type Ctx } from './match';
import { Segments } from './ui';

const W = 260, GAP = 48, H = 112, BYE = 64, SLOT = H + 16;

export function Bracket({ b, c }: { b: BracketView; c: Ctx }) {
  return useNarrow() ? <ByRound b={b} c={c} /> : <Tree b={b} c={c} />;
}

/** Phones: one round at a time. Opens at the first round that still has matches to play. */
function ByRound({ b, c }: { b: BracketView; c: Ctx }) {
  const waiting = b.rounds.findIndex((r) => r.some((m) => !m.bye && !m.score));
  const [round, setRound] = useState(waiting < 0 ? b.rounds.length - 1 : waiting);
  return (
    <div className="stack">
      {b.rounds.length > 1 && <Segments label="Tur" value={round} options={b.names.map((n, i) => [i, n])} onChange={setRound} />}
      {b.rounds[round].map((m) => <MatchBox key={m.key} m={m} c={c} />)}
      {b.third && round === b.rounds.length - 1 && <><h3>3.’lük maçı</h3><MatchBox m={b.third} c={c} /></>}
    </div>
  );
}

function Tree({ b, c }: { b: BracketView; c: Ctx }) {
  const n = b.rounds.length, full = b.rounds[0].length * SLOT;
  const cy = (r: number, i: number) => ((i + 0.5) * full) / b.rounds[r].length;
  const thirdTop = cy(n - 1, 0) + H / 2 + 20;
  return (
    <div className="scroll">
      <div style={{ width: n * W + (n - 1) * GAP }}>
        <div className="rounds" style={{ gap: GAP }}>{b.names.map((x) => <b key={x} style={{ width: W }}>{x}</b>)}</div>
        <div style={{ position: 'relative', height: Math.max(full, b.third ? thirdTop + H + 36 : 0) }}>
          {b.rounds.map((ms, r) => ms.map((m, i) => {
            const x = r * (W + GAP), y = cy(r, i), h = m.bye ? BYE : H, up = r < n - 1 ? cy(r + 1, i >> 1) : 0;
            return (
              <div key={m.key}>
                <div style={{ position: 'absolute', left: x, top: y - h / 2, width: W }}><MatchBox m={m} c={c} /></div>
                {r < n - 1 && <>
                  <i className="wire" style={{ left: x + W, top: y - 1, width: GAP / 2, height: 2 }} />
                  <i className="wire" style={{ left: x + W + GAP / 2 - 1, top: Math.min(y, up) - 1, width: 2, height: Math.abs(up - y) + 2 }} />
                  {i % 2 === 0 && <i className="wire" style={{ left: x + W + GAP / 2, top: up - 1, width: GAP / 2, height: 2 }} />}
                </>}
              </div>);
          }))}
          {b.third && <div style={{ position: 'absolute', left: (n - 1) * (W + GAP), top: thirdTop, width: W }}><h3>3.’lük maçı</h3><MatchBox m={b.third} c={c} /></div>}
        </div>
      </div>
    </div>
  );
}
