# Purpose
Flashcards that come back just before you forget them: a card you know waits longer each time, a card you miss comes back today. For languages, anatomy, law, chords, names.

# Manifest
```json
{
  "files": { "db": { "type": "sqlite", "access": "write", "create": "CREATE TABLE card (id INTEGER PRIMARY KEY, front TEXT, back TEXT, wait INTEGER DEFAULT 0, due TEXT DEFAULT '')" } },
  "options": { "title": "text?" }
}
```

```ts
const day = (add) => { const d = new Date(); d.setDate(d.getDate() + add); return d.toLocaleDateString("sv"); };
export default async ({ db }, { title = "" }) => ({
  title,
  due: await db.query("SELECT id, front, back, wait FROM card WHERE due <= ? ORDER BY due, id", [day(0)]),
  total: (await db.query("SELECT count(*) AS n FROM card"))[0].n,
  answer: (id, wait) => db.run("UPDATE card SET wait = ?, due = ? WHERE id = ?", [wait, day(wait), id]),
  add: (front, back) => db.run("INSERT INTO card (front, back, wait, due) VALUES (?, ?, 0, ?)", [front, back, day(0)]),
});
```

# Code
```tsx
import { useState } from "react";

const ANSWERS = [["Again", () => 0], ["Hard", (w) => Math.max(1, w)], ["Good", (w) => Math.max(2, w * 2)], ["Easy", (w) => Math.max(4, w * 4)]];
const when = (days) => (days === 0 ? "today" : days === 1 ? "1 day" : `${days} days`);

export default function Cards({ title, due, total, answer, add }) {
  const [open, setOpen] = useState(false), [skipped, setSkipped] = useState([]), [front, setFront] = useState(""), [back, setBack] = useState(""), [error, setError] = useState("");
  const failed = (e) => setError(e.message), card = due.find((c) => !skipped.includes(c.id)) ?? due[0];
  const reply = (wait) => answer(card.id, wait).then(() => { setOpen(false); if (wait === 0) setSkipped([...skipped.filter((id) => id !== card.id), card.id]); }, failed);
  return (
    <>
      <header><b>{title}</b><span>{due.length} due of {total}</span></header>
      {error && <p className="applet-error">{error}</p>}
      <div className="track"><i style={{ width: `${total ? ((total - due.length) / total) * 100 : 0}%` }} /></div>
      {card ? (
        <div className="card">
          <strong>{card.front}</strong>
          {open ? <p>{card.back}</p> : <button className="mod-cta" onClick={() => setOpen(true)}>Show answer</button>}
          {open && <div className="answers">{ANSWERS.map(([name, next]) => <button key={name} onClick={() => reply(next(card.wait))}>{name}<small>{when(next(card.wait))}</small></button>)}</div>}
        </div>
      ) : <div className="card"><strong>Nothing due today</strong></div>}
      <form onSubmit={(e) => { e.preventDefault(); if (front.trim() && back.trim()) add(front.trim(), back.trim()).then(() => { setFront(""); setBack(""); }, failed); }}>
        <input value={front} placeholder="New front" onChange={(e) => setFront(e.target.value)} /><input value={back} placeholder="New back" onChange={(e) => setBack(e.target.value)} /><button>Add</button>
      </form>
    </>
  );
}
```

```css
header { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: .25em 1em; margin-bottom: .75em; }
header span { color: var(--text-muted); font-size: .85em; font-variant-numeric: tabular-nums; }
svg { display: block; width: 100%; height: auto; }
svg text { font-size: 12px; fill: var(--text-muted); font-variant-numeric: tabular-nums; }
.track { height: 4px; border-radius: 2px; background: var(--background-modifier-border); overflow: hidden; }
.track i { display: block; height: 100%; background: var(--interactive-accent); }
.card { display: grid; justify-items: center; align-content: center; gap: .8em; min-height: 13em; margin: .8em 0; padding: 1.2em; text-align: center; border: 1px solid var(--background-modifier-border); border-radius: 10px; }
.card strong { font-size: 1.6em; font-weight: 600; line-height: 1.3; }
.card p { margin: 0; font-size: 1.1em; color: var(--text-muted); }
.answers { display: flex; flex-wrap: wrap; justify-content: center; gap: .5em; }
.answers button { display: grid; min-width: 5.5em; }
form { display: flex; gap: .5em; }
form input { flex: 1; min-width: 0; }
```
