# Purpose
A shaded table, darker where the number is bigger: busy hours, grades by student and task, how many customers stay. The query gives row, column and number, already in the order you want.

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
  const cells = (await db.query(sql)).map((row) => Object.values(row)), pick = (i) => [...new Set(cells.map((c) => c[i]))];
  const values = cells.map((c) => number(c[2])).filter((v) => v !== null), columns = pick(1);
  return { title, unit, columns, least: values.length ? Math.min(...values) : null, most: values.length ? Math.max(...values) : null, rows: pick(0).map((name) => ({ name, values: columns.map((c) => cells.find((x) => x[0] === name && x[1] === c)?.[2] ?? null) })) };
};
```

# Code
```tsx
export default function Grid({ title, unit, columns, rows, least, most }) {
  if (!rows.length) return <p>No rows</p>;
  const level = (v) => (v === null ? 0 : 1 + Math.min(3, Math.floor(((v - least) / (most - least || 1)) * 4)));
  const [name, column] = rows.flatMap((r) => r.values.map((v, i) => [r.name, columns[i], v])).reduce((a, b) => ((b[2] ?? -Infinity) > (a[2] ?? -Infinity) ? b : a));
  return (
    <>
      <header><b>{title}</b><span>{most === null ? "No numbers yet" : `Most: ${name}, ${column} (${most.toLocaleString()}${unit})`}</span></header>
      <div className="scroll">
        <table>
          <thead><tr><th />{columns.map((c) => <th key={c}>{c}</th>)}</tr></thead>
          <tbody>{rows.map((r) => <tr key={r.name}><th>{r.name}</th>{r.values.map((v, i) => <td key={i} data-level={level(v)}>{v === null ? "" : v.toLocaleString()}</td>)}</tr>)}</tbody>
        </table>
      </div>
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
.scroll { overflow-x: auto; }
table { border-collapse: separate; border-spacing: 2px; font-size: .85em; font-variant-numeric: tabular-nums; }
th, td { border: 0; border-radius: 4px; text-align: center; padding: .4em .3em; }
th { font-weight: 500; color: var(--text-muted); }
tbody th { text-align: left; color: var(--text-normal); }
td[data-level="0"] { background: var(--s0); }
td[data-level="1"] { background: var(--s1); color: #191919; }
td[data-level="2"] { background: var(--s2); color: #191919; }
td[data-level="3"] { background: var(--s3); color: #191919; }
td[data-level="4"] { background: var(--s4); color: #fff; }
.theme-dark td[data-level="1"], .theme-dark td[data-level="2"] { color: #fff; }
.theme-dark td[data-level="4"] { color: #191919; }
```
