# Purpose
A year of days, darker where there was more: words written, hours practised, commits, visitors. The query gives two columns: day (YYYY-MM-DD, a time after it is ignored) and a number. Rows on the same day are added up. Point at a day to read it.

# Manifest
```json
{
  "files": { "db": { "type": "sqlite", "access": "read" } },
  "options": { "sql": "text", "title": "text?", "unit": "text?" }
}
```

```ts
const DAY = 86400000;
const number = (v) => { if (v !== null && typeof v !== "number") throw new Error(`"${v}" is not a number`); return v; };
const day = (v) => { const d = String(v).slice(0, 10); if (!/^\d{4}-\d\d-\d\d$/.test(d) || Number.isNaN(Date.parse(d))) throw new Error(`"${v}" is not a day (YYYY-MM-DD)`); return d; };
export default async ({ db }, { sql, title = "", unit = "" }) => {
  const values = new Map();
  for (const [at, n] of (await db.query(sql)).map((row) => Object.values(row))) if (at !== null) values.set(day(at), (values.get(day(at)) ?? 0) + number(n));
  const last = [...values.keys()].sort().at(-1);
  if (!last) return { title, unit, weeks: [], best: 0, total: 0, active: 0 };
  const end = Date.parse(last), start = end - (52 * 7 + ((new Date(end).getUTCDay() + 6) % 7)) * DAY;
  const days = Array.from({ length: (end - start) / DAY + 1 }, (_, i) => { const date = new Date(start + i * DAY).toISOString().slice(0, 10); return { day: date, value: values.get(date) ?? 0 }; });
  const weeks = Array.from({ length: Math.ceil(days.length / 7) }, (_, i) => days.slice(i * 7, i * 7 + 7));
  return { title, unit, weeks, best: Math.max(...days.map((d) => d.value)), total: days.reduce((sum, d) => sum + d.value, 0), active: days.filter((d) => d.value > 0).length };
};
```

# Code
```tsx
import { useState } from "react";

const CELL = 13, LEFT = 30, TOP = 20;
const month = (day) => new Date(day).toLocaleString("en", { month: "short", timeZone: "UTC" });

export default function Heatmap({ title, unit, weeks, best, total, active }) {
  const [on, setOn] = useState(null);
  if (!weeks.length) return <p>No rows</p>;
  const level = (v) => (v > 0 ? Math.min(4, Math.ceil((v / best) * 4)) : 0);
  return (
    <>
      <header><b>{title}</b><span>{on ? `${on.day}: ${on.value.toLocaleString()}${unit}` : `${total.toLocaleString()}${unit} on ${active} days`}</span></header>
      <svg viewBox={`0 0 ${LEFT + weeks.length * CELL} ${TOP + 7 * CELL + 24}`} role="img" aria-label={title} onPointerLeave={() => setOn(null)}>
        {weeks.map((week, i) => i > 0 && month(week[0].day) !== month(weeks[i - 1][0].day) && i < weeks.length - 1 && <text key={i} x={LEFT + i * CELL} y={12}>{month(week[0].day)}</text>)}
        {["Mon", "Wed", "Fri"].map((name, i) => <text key={name} x={0} y={TOP + i * 2 * CELL + 10}>{name}</text>)}
        {weeks.map((week, i) => week.map((d, j) => <rect key={d.day} x={LEFT + i * CELL} y={TOP + j * CELL} width={CELL - 2} height={CELL - 2} rx={2.5} fill={`var(--s${level(d.value)})`} onPointerEnter={() => setOn(d)} />))}
        <g transform={`translate(${LEFT + weeks.length * CELL - 140} ${TOP + 7 * CELL + 9})`}>
          <text x={0} y={10}>Less</text>{[0, 1, 2, 3, 4].map((s) => <rect key={s} x={32 + s * CELL} width={CELL - 2} height={CELL - 2} rx={2.5} fill={`var(--s${s})`} />)}<text x={104} y={10}>More</text>
        </g>
      </svg>
    </>
  );
}
```

```css
body { --s0: #8881; --s1: #cce3fd; --s2: #84b9f3; --s3: #338ced; --s4: #1757ac; }
body.theme-dark { --s1: #0e3d7e; --s2: #1b64be; --s3: #338ced; --s4: #9dc8f7; }
header { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: .25em 1em; margin-bottom: .75em; }
header span { color: var(--text-muted); font-size: .85em; font-variant-numeric: tabular-nums; }
svg { display: block; width: 100%; height: auto; }
svg text { font-size: 12px; fill: var(--text-muted); font-variant-numeric: tabular-nums; }
svg text { font-size: 10.5px; }
```
