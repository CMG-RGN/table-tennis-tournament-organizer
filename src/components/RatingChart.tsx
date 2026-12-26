import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { formatDay } from '../lib/dates';
import type { Point } from '../lib/history';

const H = 300, TOP = 20, BOTTOM = 34, LEFT = 48, RIGHT = 56;

/** Round axis steps: 10, 20, 50, 100... */
function yTicks(lo: number, hi: number): number[] {
  const raw = (hi - lo) / 4, pow = 10 ** Math.floor(Math.log10(raw));
  const step = Math.max(10, [1, 2, 5, 10].map((k) => k * pow).find((s) => s >= raw)!);
  const out: number[] = [];
  for (let v = Math.floor(lo / step) * step; ; v += step) { out.push(v); if (v >= hi) return out; }
}

export default function RatingChart({ points, label, name }: { points: Point[]; label: (p: Point) => string; name: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0), [active, setActive] = useState<number | null>(null);
  useEffect(() => {
    const o = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    o.observe(box.current!);
    return () => o.disconnect();
  }, []);
  const ratings = points.map((p) => p.rating), lo = Math.min(...ratings), hi = Math.max(...ratings);
  const ticks = yTicks(hi - lo < 40 ? lo - 20 : lo, hi - lo < 40 ? hi + 20 : hi);
  const x0 = points[0].x, span = points[points.length - 1].x - x0, inner = Math.max(1, width - LEFT - RIGHT);
  const X = (v: number) => LEFT + (span ? ((v - x0) / span) * inner : inner / 2);
  const Y = (v: number) => TOP + (1 - (v - ticks[0]) / (ticks[ticks.length - 1] - ticks[0])) * (H - TOP - BOTTOM);
  const xy = points.map((p) => [X(p.x), Y(p.rating)] as const);

  // Evenly spaced whole days, as many as fit without overlapping.
  const days = Math.floor(points[points.length - 1].x) - Math.floor(x0), count = Math.min(days, Math.max(1, Math.floor(inner / 110)));
  const long = days > 330, seen = new Set<string>();
  const xTicks = Array.from({ length: count + 1 }, (_, i) => Math.floor(x0) + (count ? Math.round((days * i) / count) : 0))
    .map((d) => ({ d, text: formatDay(d, long ? { month: 'short', year: 'numeric' } : { day: 'numeric', month: 'short' }) }))
    .filter((t) => !seen.has(t.text) && seen.add(t.text));

  const last = points.length - 1, now = active === null ? null : points[active];
  const move = (e: PointerEvent) => {
    const px = e.clientX - box.current!.getBoundingClientRect().left;
    setActive(xy.reduce((best, [x], i) => (Math.abs(x - px) < Math.abs(xy[best][0] - px) ? i : best), 0));
  };
  const key = (e: KeyboardEvent) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (step) { e.preventDefault(); setActive((a) => Math.min(last, Math.max(0, (a ?? (step > 0 ? -1 : last + 1)) + step))); }
    if (e.key === 'Escape') setActive(null);
  };
  return (
    <div ref={box} className="chart" tabIndex={0} role="group" aria-label={`${name} puan grafiği. Noktalar arasında ok tuşlarıyla gezinin.`}
      onPointerMove={move} onPointerDown={move} onPointerLeave={() => setActive(null)} onKeyDown={key} onBlur={() => setActive(null)}>
      {width > 0 && <svg width={width} height={H} role="img" aria-label={`Puan ${points[0].rating} ile başladı, şimdi ${points[last].rating}.`}>
        {ticks.map((t) => <g key={t}><line x1={LEFT} x2={width - RIGHT} y1={Y(t)} y2={Y(t)} className="grid" /><text x={LEFT - 10} y={Y(t) + 5} textAnchor="end">{t}</text></g>)}
        {xTicks.map(({ d, text }) => <text key={d} x={X(d)} y={H - 8} textAnchor="middle">{text}</text>)}
        {now && <line x1={xy[active!][0]} x2={xy[active!][0]} y1={TOP} y2={H - BOTTOM} className="cross" />}
        <polyline points={xy.map((p) => p.join(',')).join(' ')} className="line" />
        {xy.map(([x, y], i) => (points.length <= 60 || i === active || i === last) && <circle key={points[i].id} cx={x} cy={y} r={i === active ? 7 : 4.5} className="dot" />)}
        {active === null && <text x={xy[last][0] + 11} y={xy[last][1] + 5} className="end-label">{points[last].rating}</text>}
      </svg>}
      {now && <div className="tip" role="status" style={{ left: Math.min(Math.max(xy[active!][0], 105), width - 105), top: xy[active!][1] < 110 ? xy[active!][1] + 16 : xy[active!][1] - 94 }}>
        <b>{now.rating}{now.change ? <span> ({now.change > 0 ? '+' : '−'}{Math.abs(now.change)})</span> : null}</b><span>{label(now)}</span><span>{formatDay(Math.floor(now.x))}</span></div>}
    </div>
  );
}
