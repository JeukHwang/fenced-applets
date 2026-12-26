# Purpose
Draw a query with two columns, a name and a number, as bars.

# Manifest
```json
{
  "files": { "db": { "type": "sqlite", "access": "read" } },
  "options": { "sql": "text", "unit": "text?" }
}
```

```ts
const number = (v) => { if (v !== null && typeof v !== "number") throw new Error(`"${v}" is not a number`); return v; };
export default async ({ db }, { sql, unit = "" }) => {
  const rows = (await db.query(sql)).map((row) => Object.values(row));
  const values = rows.map((r) => number(r[1])), least = Math.min(...values, 0);
  return { unit, rows, least, most: Math.max(...values, least < 0 ? 0 : 1) };
};
```

# Code
```tsx
export default function Bars({ rows, least, most, unit }) {
  if (!rows.length) return <p>No rows</p>;
  const share = (v) => `${(v / (most - least)) * 100}%`;  // below zero, a bar goes to the left
  return (
    <div className="bars">
      {rows.map(([name, value], i) => (
        <div key={i}>
          <span>{name}</span>
          <i style={{ marginLeft: share(Math.min(value, 0) - least), width: share(Math.abs(value)) }} />
          <b>{value === null ? "-" : `${value.toLocaleString()}${unit}`}</b>
        </div>
      ))}
    </div>
  );
}
```

```css
.bars > div { display: grid; grid-template-columns: 7em 1fr 6em; align-items: center; gap: .75em; padding: .25em 0; }
.bars i { height: 1em; border-radius: 3px; background: var(--interactive-accent); }
.bars b { font-weight: 500; text-align: right; font-variant-numeric: tabular-nums; }
```
