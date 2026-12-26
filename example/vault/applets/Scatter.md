# Purpose
Two measurements against each other, with a straight line fitted to each group: dose and response, price and sales, study time and score. The query gives x, y and, if you want, a group (at most three).

# Manifest
```json
{
  "files": { "db": { "type": "sqlite", "access": "read" } },
  "options": { "sql": "text", "title": "text?", "x": "text?", "y": "text?" }
}
```

```ts
const number = (v) => { if (v !== null && typeof v !== "number") throw new Error(`"${v}" is not a number`); return v; };
export default async ({ db }, { sql, title = "", x = "x", y = "y" }) => {
  const points = (await db.query(sql)).map((row) => Object.values(row)).filter((r) => r[0] !== null && r[1] !== null).map(([a, b, group = ""]) => ({ a: number(a), b: number(b), group }));
  const names = [...new Set(points.map((p) => p.group))];
  if (names.length > 3) throw new Error("At most three groups");
  const groups = names.map((name) => {
    const list = points.filter((p) => p.group === name), n = list.length, mean = (f) => list.reduce((sum, p) => sum + f(p), 0) / n;
    const ma = mean((p) => p.a), mb = mean((p) => p.b), sab = mean((p) => (p.a - ma) * (p.b - mb)), saa = mean((p) => (p.a - ma) ** 2), sbb = mean((p) => (p.b - mb) ** 2);
    const slope = saa ? sab / saa : 0;
    return { name, n, slope, base: mb - slope * ma, r2: saa && sbb ? sab ** 2 / (saa * sbb) : 0, from: Math.min(...list.map((p) => p.a)), to: Math.max(...list.map((p) => p.a)) };
  });
  return { title, x, y, points, groups };
};
```

# Code
```tsx
import { useState } from "react";

const W = 720, H = 340, T = 10, B = 42;
const widest = (ticks) => Math.max(...ticks.map((t) => String(t).length));
function scale(values, from, to) {
  const lo = Math.min(...values), hi = Math.max(...values), raw = (hi - lo || 1) / 5, p = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 5, 10].find((m) => m * p >= raw) * p;
  const a = Math.floor(lo / step) * step, b = Math.max(Math.ceil(hi / step) * step, a + step);
  return { at: (v) => from + ((v - a) / (b - a)) * (to - from), ticks: Array.from({ length: Math.round((b - a) / step) + 1 }, (_, i) => Number((a + i * step).toPrecision(12))) };
}

export default function Scatter({ title, x, y, points, groups }) {
  const [on, setOn] = useState(null);
  if (!points.length) return <p>No rows</p>;
  const v = scale(points.map((p) => p.b), H - B, T), L = Math.max(48, 26 + 7 * widest(v.ticks));
  const across = points.map((p) => p.a), R = Math.max(12, 3.6 * widest(scale(across, 0, 1).ticks)), h = scale(across, L, W - R);
  return (
    <>
      <header><b>{title}</b><span>{on ? `${on.group} ${x} ${on.a}, ${y} ${on.b}` : `${points.length} points`}</span></header>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={title} onPointerLeave={() => setOn(null)}>
        {v.ticks.map((t) => <g key={t}><line x1={L} x2={W - R} y1={v.at(t)} y2={v.at(t)} className="grid" /><text x={L - 8} y={v.at(t) + 4} textAnchor="end">{t}</text></g>)}
        {h.ticks.map((t) => <text key={t} x={h.at(t)} y={H - B + 18} textAnchor="middle">{t}</text>)}
        <text x={(L + W - R) / 2} y={H - 4} textAnchor="middle">{x}</text>
        <text transform={`translate(11 ${(T + H - B) / 2}) rotate(-90)`} textAnchor="middle">{y}</text>
        {groups.map((g, i) => <line key={g.name} x1={h.at(g.from)} x2={h.at(g.to)} y1={v.at(g.base + g.slope * g.from)} y2={v.at(g.base + g.slope * g.to)} stroke={`var(--c${i})`} strokeWidth={2} strokeLinecap="round" />)}
        {points.map((p, i) => <circle key={i} cx={h.at(p.a)} cy={v.at(p.b)} r={on === p ? 7 : 5} fill={`var(--c${groups.findIndex((g) => g.name === p.group)})`} fillOpacity={0.75} className="dot" onPointerEnter={() => setOn(p)} />)}
      </svg>
      <p className="legend">{groups.map((g, i) => <span key={g.name}><i style={{ background: `var(--c${i})` }} />{g.name || "All"}: slope {g.slope.toPrecision(3)}, R² {g.r2.toFixed(2)}, n {g.n}</span>)}</p>
    </>
  );
}
```

```css
body { --c0: #257de0; --c1: #f47230; --c2: #00b894; }
body.theme-dark { --c0: #338ced; --c1: #e76624; --c2: #00a888; }
header { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: .25em 1em; margin-bottom: .75em; }
header span { color: var(--text-muted); font-size: .85em; font-variant-numeric: tabular-nums; }
svg { display: block; width: 100%; height: auto; }
svg text { font-size: 12px; fill: var(--text-muted); font-variant-numeric: tabular-nums; }
.grid { stroke: var(--background-modifier-border); }
.dot { stroke: var(--background-primary); stroke-width: 1.5; }
.legend { display: flex; flex-wrap: wrap; gap: .3em 1.2em; margin: .5em 0 0; font-size: .85em; color: var(--text-muted); }
.legend i { display: inline-block; width: .7em; height: .7em; border-radius: 50%; margin-right: .45em; }
```
