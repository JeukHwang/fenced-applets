# Purpose
Show how a whole is split, and how the split changes from step to step: money over the years, energy by source, a team by role. Click a column for its numbers. The query gives three columns: step, name, value. At most six names.

# Manifest
```json
{
  "files": { "db": { "type": "sqlite", "access": "read" } },
  "options": { "sql": "text", "title": "text?", "unit": "text?" }
}
```

```ts
const number = (v) => { if (v !== null && typeof v !== "number") throw new Error(`"${v}" is not a number`); return v; };
export default async ({ db }, { sql, title = "", unit = "" }) => {
  const rows = (await db.query(sql)).map((row) => Object.values(row)), pick = (i) => [...new Set(rows.map((r) => r[i]))];
  if (rows.some((r) => number(r[2]) < 0)) throw new Error("A part of a whole cannot be less than 0");
  const names = pick(1);
  if (names.length > 6) throw new Error(`${names.length} names. Group the small ones as "Other" in the query: six is the most`);
  const steps = pick(0).map((step) => {
    const values = names.map((name) => rows.filter((r) => r[0] === step && r[1] === name).reduce((sum, r) => sum + r[2], 0));
    return { step, values, total: values.reduce((a, b) => a + b, 0) };
  });
  return { title, unit, names, steps };
};
```

# Code
```tsx
import { useState } from "react";

const W = 720, H = 300, TOP = 44, BAR = 14, GAP = 3, LEFT = 4, RIGHT = 175;
const short = (n) => Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(n);

export default function Flow({ title, unit, names, steps }) {
  const [at, setAt] = useState(steps.length - 1);
  if (!steps.length) return <p>No rows</p>;
  const now = steps[Math.min(at, steps.length - 1)], x = (i) => LEFT + (i * (W - LEFT - RIGHT)) / Math.max(steps.length - 1, 1);
  const columns = steps.map(({ values, total }) => {
    const room = H - GAP * (values.filter((v) => v > 0).length - 1);
    let y = TOP;
    return values.map((v) => { const h = total ? (v / total) * room : 0, box = { y0: y, y1: y + h, share: total ? v / total : 0 }; if (h) y += h + GAP; return box; });
  });
  const ribbon = (i, a, b) => { const l = x(i) + BAR, r = x(i + 1), m = (l + r) / 2; return `M${l},${a.y0}C${m},${a.y0} ${m},${b.y0} ${r},${b.y0}V${b.y1}C${m},${b.y1} ${m},${a.y1} ${l},${a.y1}Z`; };
  return (
    <>
      <header><b>{title}</b><span>{now.step}: {now.total.toLocaleString()}{unit}</span></header>
      <svg viewBox={`0 0 ${W} ${TOP + H + 4}`} role="img" aria-label={title}>
        {columns.slice(1).map((column, i) => column.map((b, j) => columns[i][j].share > 0 && b.share > 0 && <path key={`${i}-${j}`} d={ribbon(i, columns[i][j], b)} fill={`var(--c${j})`} opacity={i === at || i + 1 === at ? 0.38 : 0.2} />))}
        {columns.map((column, i) => (
          <g key={i} onClick={() => setAt(i)} className="column">
            <rect x={x(i) - 4} y={0} width={110} height={TOP + H} fill="transparent" />
            <text x={x(i)} y={13} className="step">{steps[i].step}</text>
            <text x={x(i)} y={30}>{short(steps[i].total)}{unit}</text>
            {column.map((b, j) => b.share > 0 && (
              <g key={j}>
                <rect x={x(i)} y={b.y0} width={BAR} height={b.y1 - b.y0} rx={3} fill={`var(--c${j})`} />
                {b.y1 - b.y0 > 13 && <text x={x(i) + BAR + 7} y={(b.y0 + b.y1) / 2 + 4}><tspan className="step">{Math.round(b.share * 100)}%</tspan>{i === steps.length - 1 && ` ${names[j]}`}</text>}
              </g>
            ))}
          </g>
        ))}
      </svg>
      <ul>{names.map((name, j) => <li key={name}><i style={{ background: `var(--c${j})` }} />{name}<b>{now.values[j].toLocaleString()}{unit}</b></li>)}</ul>
    </>
  );
}
```

```css
body { --c0: #257de0; --c1: #f47230; --c2: #00b894; --c3: #f2a600; --c4: #ee7fac; --c5: #008a17; }
body.theme-dark { --c0: #338ced; --c1: #e76624; --c2: #00a888; --c3: #d28e05; --c4: #e24d8b; --c5: #0aac23; }
header { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: .25em 1em; margin-bottom: .75em; }
header span { color: var(--text-muted); font-size: .85em; font-variant-numeric: tabular-nums; }
svg { display: block; width: 100%; height: auto; }
svg text { font-size: 12px; fill: var(--text-muted); font-variant-numeric: tabular-nums; }
.column { cursor: pointer; }
svg .step { fill: var(--text-normal); font-weight: 600; }
ul { list-style: none; margin: .75em 0 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fit, minmax(14em, 1fr)); gap: .3em 2em; font-size: .9em; }
li { display: flex; align-items: center; gap: .5em; }
li i { width: .7em; height: .7em; border-radius: 3px; }
li b { margin-left: auto; font-weight: 500; font-variant-numeric: tabular-nums; }
```
