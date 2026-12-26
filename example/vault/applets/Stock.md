# Purpose
What is left, and what to order. Press + or - as things come and go. The mark on each bar is where you should order again. For a kitchen, a shop, a lab, a workshop.

# Manifest
```json
{
  "files": { "db": { "type": "sqlite", "access": "write", "create": "CREATE TABLE stock (id INTEGER PRIMARY KEY, name TEXT, unit TEXT, have REAL, low REAL, full REAL)" } },
  "options": { "title": "text?" }
}
```

```ts
export default async ({ db }, { title = "" }) => ({
  title,
  items: await db.query("SELECT id, name, unit, have, low, full FROM stock ORDER BY have > low, have / full, name"),
  change: (id, by) => db.run("UPDATE stock SET have = max(0, have + ?) WHERE id = ?", [by, id]),
});
```

# Code
```tsx
import { useState } from "react";

export default function Stock({ title, items, change }) {
  const [error, setError] = useState("");
  const low = items.filter((i) => i.have <= i.low), by = (id, n) => change(id, n).catch((e) => setError(e.message));
  return (
    <>
      <header><b>{title}</b><span>{low.length ? `${low.length} to order` : "Nothing to order"}</span></header>
      {error && <p className="applet-error">{error}</p>}
      {items.map((i) => (
        <div key={i.id} className="item" data-low={i.have <= i.low}>
          <span>{i.name}</span>
          <div className="bar"><i style={{ width: `${Math.min(i.have / i.full, 1) * 100}%` }} /><u style={{ left: `${(i.low / i.full) * 100}%` }} /></div>
          <b>{i.have.toLocaleString()} {i.unit}</b>
          <em>{i.have <= i.low && "▲ Order"}</em>
          <span className="buttons"><button aria-label={`One less ${i.name}`} onClick={() => by(i.id, -1)}>−</button><button aria-label={`One more ${i.name}`} onClick={() => by(i.id, 1)}>+</button></span>
        </div>
      ))}
      {low.length > 0 && <p className="order"><b>Order:</b> {low.map((i) => `${i.name} ${Math.ceil(i.full - i.have)} ${i.unit}`).join(", ")}</p>}
    </>
  );
}
```

```css
body { --ok: #257de0; --low: #dc3c3d; }
body.theme-dark { --ok: #338ced; }
header { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: .25em 1em; margin-bottom: .75em; }
header span { color: var(--text-muted); font-size: .85em; font-variant-numeric: tabular-nums; }
svg { display: block; width: 100%; height: auto; }
svg text { font-size: 12px; fill: var(--text-muted); font-variant-numeric: tabular-nums; }
.item { display: grid; grid-template-columns: 9em 1fr 5.5em 4.5em auto; align-items: center; gap: .8em; padding: .3em 0; font-size: .95em; }
.bar { position: relative; height: 10px; border-radius: 4px; background: var(--background-modifier-border); }
.bar i { position: absolute; inset: 0 auto 0 0; border-radius: 4px; background: var(--ok); }
[data-low=true] .bar i { background: var(--low); }
.bar u { position: absolute; top: -3px; bottom: -3px; width: 2px; background: var(--text-normal); }
.item b { font-weight: 500; text-align: right; font-variant-numeric: tabular-nums; }
.item em { font-style: normal; font-size: .85em; font-weight: 600; }
.buttons { display: flex; gap: .3em; }
.buttons button { padding: 0 .6em; }
.order { margin: .8em 0 0; padding: .6em .8em; border-radius: 6px; background: var(--background-secondary); font-size: .9em; }
```
