# Purpose
Lines over time with an optional goal: visits, weight on the bar, sales, sleep. The query gives a label first, then one column for each line (at most four). Point at the chart to read a moment.

# Manifest
```json
{
  "files": { "db": { "type": "sqlite", "access": "read" } },
  "options": { "sql": "text", "title": "text?", "unit": "text?", "goal": "number?" }
}
```

```ts
const number = (v) => { if (v !== null && typeof v !== "number") throw new Error(`"${v}" is not a number`); return v; };
export default async ({ db }, { sql, title = "", unit = "", goal }) => {
  const rows = await db.query(sql), [, ...names] = Object.keys(rows[0] ?? {});
  if (names.length > 4) throw new Error("At most four lines");
  return { title, unit, goal, names, rows: rows.map((r) => Object.values(r).map((v, i) => (i ? number(v) : v))) };
};
```

# Code
```tsx
import { useState } from "react";

const W = 720, H = 300, R = 100, T = 12, B = 26;

export default function Trend({ title, unit, goal, names, rows }) {
  const [on, setOn] = useState(null);
  if (!rows.length) return <p>No rows</p>;
  const all = rows.flatMap((r) => r.slice(1)).filter((v) => v !== null), low = Math.min(...all, goal ?? 0, 0), top = Math.max(...all, goal ?? 0, low < 0 ? 0 : 1);
  const p = 10 ** Math.floor(Math.log10((top - low) / 4)), step = [1, 2, 5, 10].find((m) => m * p >= (top - low) / 4) * p, min = Math.floor(low / step), max = Math.ceil(top / step);  // min and max count steps
  const ticks = Array.from({ length: max - min + 1 }, (_, i) => (min + i) * step), L = Math.max(44, 12 + 7 * Math.max(...ticks.map((t) => t.toLocaleString().length)));
  const x = (i) => L + (i / Math.max(rows.length - 1, 1)) * (W - L - R), y = (v) => H - B - ((v / step - min) / (max - min)) * (H - T - B), at = on ?? rows.length - 1, every = Math.ceil(rows.length / 8);
  const line = (j) => rows.map((r, i) => (r[j + 1] === null ? "" : `${i && rows[i - 1][j + 1] !== null ? "L" : "M"}${x(i)},${y(r[j + 1])}`)).join("");
  const labels = names.map((name, j) => ({ name, j, v: rows.at(-1)[j + 1] })).filter((l) => l.v !== null);
  return (
    <>
      <header><b>{title}</b><span>{rows[at][0]}: {names.map((n, j) => `${n} ${rows[at][j + 1]?.toLocaleString() ?? "-"}${unit}`).join(", ")}</span></header>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={title} onPointerLeave={() => setOn(null)} onPointerMove={(e) => { const b = e.currentTarget.getBoundingClientRect(), i = Math.round((((e.clientX - b.left) / b.width) * W - L) / (W - L - R) * (rows.length - 1)); setOn(Math.min(Math.max(i, 0), rows.length - 1)); }}>
        {ticks.map((t) => <g key={t}><line x1={L} x2={W - R} y1={y(t)} y2={y(t)} className="grid" /><text x={L - 8} y={y(t) + 4} textAnchor="end">{t.toLocaleString()}</text></g>)}
        {rows.map((r, i) => i % every === 0 && <text key={i} x={x(i)} y={H - 6} textAnchor="middle">{r[0]}</text>)}
        {goal !== undefined && <><line x1={L} x2={W - R} y1={y(goal)} y2={y(goal)} className="goal" /><text x={W - R + 12} y={y(goal) + 4}>Goal {goal.toLocaleString()}</text></>}
        {on !== null && <line x1={x(on)} x2={x(on)} y1={T} y2={H - B} className="cross" />}
        {names.map((n, j) => <path key={n} d={line(j)} fill="none" stroke={`var(--c${j})`} strokeWidth={2.25} strokeLinejoin="round" strokeLinecap="round" />)}
        {names.map((n, j) => rows[at][j + 1] !== null && <circle key={n} cx={x(at)} cy={y(rows[at][j + 1])} r={5} fill={`var(--c${j})`} className="dot" />)}
        {labels.map((l) => <text key={l.name} x={W - R + 12} y={y(l.v) + 4} className="name">{l.name}</text>)}
      </svg>
    </>
  );
}
```

```css
body { --c0: #257de0; --c1: #f47230; --c2: #00b894; --c3: #f2a600; }
body.theme-dark { --c0: #338ced; --c1: #e76624; --c2: #00a888; --c3: #d28e05; }
header { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: .25em 1em; margin-bottom: .75em; }
header span { color: var(--text-muted); font-size: .85em; font-variant-numeric: tabular-nums; }
svg { display: block; width: 100%; height: auto; }
svg text { font-size: 12px; fill: var(--text-muted); font-variant-numeric: tabular-nums; }
.grid { stroke: var(--background-modifier-border); }
.goal { stroke: var(--text-muted); stroke-width: 1.5; stroke-dasharray: 6 4; }
.cross { stroke: var(--text-faint); }
.dot { stroke: var(--background-primary); stroke-width: 2; }
svg .name { fill: var(--text-normal); font-weight: 600; }
```
