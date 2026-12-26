import type { BracketView } from '../lib/model';
import { MatchBox, type Ctx } from './match';

const W = 270, GAP = 56, H = 116, SLOT = H + 18;
export function Bracket({ b, c }: { b: BracketView; c: Ctx }) {
  const n = b.rounds.length, height = Math.max(b.rounds[0].length * SLOT, b.third ? SLOT * 2 + 60 : 0);
  const cy = (r: number, i: number) => ((i + 0.5) * b.rounds[0].length * SLOT) / b.rounds[r].length;
  const finalY = cy(n - 1, 0), thirdTop = finalY + H / 2 + 24;
  return (
    <div className="scroll">
      <div style={{ width: n * W + (n - 1) * GAP }}>
        <div className="rounds" style={{ gap: GAP }}>{b.names.map((x) => <b key={x} style={{ width: W }}>{x}</b>)}</div>
        <div style={{ position: 'relative', height: Math.max(height, b.third ? thirdTop + H + 40 : 0) }}>
          {b.rounds.map((ms, r) => ms.map((m, i) => {
            const x = r * (W + GAP), y = cy(r, i), h = m.bye ? 64 : H, up = r < n - 1 ? cy(r + 1, i >> 1) : 0;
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
          {b.third && <div style={{ position: 'absolute', left: (n - 1) * (W + GAP), top: thirdTop, width: W }}><b className="thirdname">3.’lük maçı</b><MatchBox m={b.third} c={c} /></div>}
        </div>
      </div>
    </div>
  );
}
