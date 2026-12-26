# Purpose
Cards in columns, for anything that moves through stages: sales, job applications, articles, repairs. Drag a card, or use its arrows. `stages` is the columns, in order, with commas between. Cards in any other stage are counted below the board.

# Manifest
```json
{
  "files": { "db": { "type": "sqlite", "access": "write", "create": "CREATE TABLE deal (id INTEGER PRIMARY KEY, title TEXT, note TEXT, value REAL, stage TEXT)" } },
  "options": { "stages": "text", "title": "text?", "unit": "text?" }
}
```

```ts
export default async ({ db }, { stages, title = "", unit = "" }) => ({
  title, unit,
  stages: stages.split(",").map((s) => s.trim()).filter(Boolean),
  deals: await db.query("SELECT id, title, note, value, stage FROM deal ORDER BY value DESC, id"),
  move: (id, stage) => db.run("UPDATE deal SET stage = ? WHERE id = ?", [stage, id]),
  add: (name, stage) => db.run("INSERT INTO deal (title, note, value, stage) VALUES (?, '', 0, ?)", [name, stage]),
});
```

# Code
```tsx
import { useState } from "react";

export default function Board({ title, unit, stages, deals, move, add }) {
  const [text, setText] = useState(""), [over, setOver] = useState(""), [error, setError] = useState("");
  const failed = (e) => setError(e.message), sum = (list) => list.reduce((a, d) => a + (d.value ?? 0), 0);
  const others = Object.entries(Object.groupBy(deals.filter((d) => !stages.includes(d.stage)), (d) => d.stage || "no stage")).map(([stage, list]) => `${list.length} in ${stage}`);
  return (
    <>
      <header>
        <b>{title}</b>
        <form onSubmit={(e) => { e.preventDefault(); if (text.trim()) add(text.trim(), stages[0]).then(() => setText(""), failed); }}><input value={text} placeholder={`Add to ${stages[0]}`} onChange={(e) => setText(e.target.value)} /></form>
      </header>
      {error && <p className="applet-error">{error}</p>}
      <div className="board">
        {stages.map((stage, i) => {
          const list = deals.filter((d) => d.stage === stage);
          return (
            <section key={stage} data-over={over === stage} onDragOver={(e) => { e.preventDefault(); setOver(stage); }} onDragLeave={() => setOver("")} onDrop={(e) => { e.preventDefault(); setOver(""); move(Number(e.dataTransfer.getData("text")), stage).catch(failed); }}>
              <h4>{stage} <small>{list.length}</small>{sum(list) > 0 && <span>{sum(list).toLocaleString()}{unit}</span>}</h4>
              {list.map((d) => (
                <article key={d.id} draggable onDragStart={(e) => e.dataTransfer.setData("text", String(d.id))}>
                  <b>{d.title}</b>
                  {d.note && <small>{d.note}</small>}
                  <footer>
                    <span>{d.value ? `${d.value.toLocaleString()}${unit}` : ""}</span>
                    {i > 0 && <button aria-label={`Move ${d.title} back`} onClick={() => move(d.id, stages[i - 1]).catch(failed)}>←</button>}
                    {i < stages.length - 1 && <button aria-label={`Move ${d.title} on`} onClick={() => move(d.id, stages[i + 1]).catch(failed)}>→</button>}
                  </footer>
                </article>
              ))}
            </section>
          );
        })}
      </div>
      {others.length > 0 && <p className="others">Not shown: {others.join(", ")}</p>}
    </>
  );
}
```

```css
header { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: .25em 1em; margin-bottom: .75em; }
header span { color: var(--text-muted); font-size: .85em; font-variant-numeric: tabular-nums; }
svg { display: block; width: 100%; height: auto; }
svg text { font-size: 12px; fill: var(--text-muted); font-variant-numeric: tabular-nums; }
.others { margin: .6em 0 0; color: var(--text-muted); font-size: .85em; }
.board { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(10em, 1fr); gap: .6em; overflow-x: auto; }
section { background: var(--background-secondary); border-radius: 8px; padding: .6em; outline: 2px solid transparent; }
section[data-over=true] { outline-color: var(--interactive-accent); }
h4 { display: flex; align-items: baseline; gap: .4em; margin: 0 0 .6em; font-size: .85em; }
h4 span { margin-left: auto; font-weight: 400; color: var(--text-muted); }
article { display: grid; gap: .15em; background: var(--background-primary); border: 1px solid var(--background-modifier-border); border-radius: 6px; padding: .55em .65em; margin-bottom: .5em; font-size: .85em; line-height: 1.35; cursor: grab; }
article b { font-weight: 600; }
footer { display: flex; align-items: center; gap: .25em; margin-top: .3em; font-variant-numeric: tabular-nums; }
footer span { margin-right: auto; }
footer button { padding: 0 .4em; border: 0; background: none; color: var(--text-muted); }
```
