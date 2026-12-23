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
export default async ({ db }, { sql, unit = "" }) => {
  const rows = (await db.query(sql)).map((row) => Object.values(row));
  return { unit, rows, most: Math.max(...rows.map((r) => r[1]), 1) };
};
```

# Code
```tsx
export default function Bars({ rows, most, unit }) {
  return (
    <div className="bars">
      {rows.map(([name, value]) => (
        <div key={name}>
          <span>{name}</span>
          <i style={{ width: `${(value / most) * 100}%` }} />
          <b>{value.toLocaleString()}{unit}</b>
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
