# Purpose
A plan as bars on a calendar, coloured by team, filled as far as each task is done. The query gives: name, group, start, end (YYYY-MM-DD) and how much is done (0 to 1). A task without an end is drawn as one day, and is never late; one without any date has no bar. At most six groups. `today` moves the line for a printed plan; leave it out for the real day.

# Manifest
```json
{
  "files": { "db": { "type": "sqlite", "access": "read" } },
  "options": { "sql": "text", "title": "text?", "today": "text?" }
}
```

```ts
const day = (v) => { const d = String(v).slice(0, 10); if (!/^\d{4}-\d\d-\d\d$/.test(d) || Number.isNaN(Date.parse(d))) throw new Error(`"${v}" is not a day (YYYY-MM-DD)`); return d; };
const time = (v) => (v === null ? null : Date.parse(day(v)));
export default async ({ db }, { sql, title = "", today = new Date().toLocaleDateString("sv") }) => {
  const tasks = (await db.query(sql)).map((row) => { const [name, group, start, end, done] = Object.values(row), from = time(start) ?? time(end); return { name, group: group ?? "No group", start: from, end: from === null ? null : (time(end) ?? from) + 86400000, open: end === null, done: done ?? 0 }; });
  const groups = [...new Set(tasks.map((t) => t.group))];
  if (groups.length > 6) throw new Error("At most six groups");
  return { title, tasks, groups, today: Date.parse(today) };
};
```

# Code
```tsx
const W = 720, LEFT = 170, ROW = 28, TOP = 24, DAY = 86400000;
const date = (t) => new Date(t).toLocaleString("en", { month: "short", day: "numeric", timeZone: "UTC" });

export default function Timeline({ title, tasks, groups, today }) {
  if (!tasks.length) return <p>No rows</p>;
  const dated = tasks.filter((t) => t.start !== null), from = dated.length ? Math.min(...dated.map((t) => t.start)) : today, to = dated.length ? Math.max(...dated.map((t) => t.end)) : today + DAY, x = (t) => LEFT + ((t - from) / (to - from)) * (W - LEFT - 4), bottom = TOP + tasks.length * ROW;
  const step = Math.max(1, Math.ceil((to - from) / DAY / 7 / 8)) * 7 * DAY, ticks = [];
  for (let t = from; t < to - step / 3; t += step) ticks.push(t);
  const late = dated.filter((t) => !t.open && t.end <= today && t.done < 1).length, inside = today >= from && today <= to;
  return (
    <>
      <header><b>{title}</b><span>{tasks.filter((t) => t.done >= 1).length} of {tasks.length} done{late > 0 && `, ${late} late`}</span></header>
      <svg viewBox={`0 0 ${W} ${bottom + 20}`} role="img" aria-label={title}>
        {ticks.map((t) => <g key={t}><line x1={x(t)} x2={x(t)} y1={TOP - 4} y2={bottom} className="grid" /><text x={x(t)} y={12}>{date(t)}</text></g>)}
        {tasks.map((t, i) => {
          const y = TOP + i * ROW + 6, w = Math.max(x(t.end) - x(t.start), 6), color = `var(--c${groups.indexOf(t.group)})`;
          return (
            <g key={i}>
              <title>{`${t.name}: ${t.start === null ? "no date" : `${date(t.start)} to ${t.open ? "?" : date(t.end - DAY)}`}, ${Math.round(t.done * 100)}%`}</title>
              <text x={0} y={y + 13} className="name">{t.name}</text>
              {t.start !== null && <rect x={x(t.start)} y={y} width={w} height={17} rx={4} fill={color} opacity={0.25} />}
              {t.start !== null && t.done > 0 && <rect x={x(t.start)} y={y} width={w * Math.min(t.done, 1)} height={17} rx={4} fill={color} />}
            </g>
          );
        })}
        {inside && <><line x1={x(today)} x2={x(today)} y1={TOP - 4} y2={bottom + 4} className="today" /><text x={x(today)} y={bottom + 17} textAnchor="middle" className="name">Today</text></>}
      </svg>
      <p className="legend">{groups.map((g, i) => <span key={g}><i style={{ background: `var(--c${i})` }} />{g}</span>)}</p>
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
svg .name { fill: var(--text-normal); }
.grid { stroke: var(--background-modifier-border); }
.today { stroke: var(--text-normal); stroke-width: 1.5; }
.legend { display: flex; flex-wrap: wrap; gap: .3em 1.2em; margin: .5em 0 0; font-size: .85em; color: var(--text-muted); }
.legend i { display: inline-block; width: .7em; height: .7em; border-radius: 3px; margin-right: .45em; }
```
