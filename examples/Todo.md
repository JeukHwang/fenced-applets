# Purpose
A small to-do list kept in a SQLite file, with the title of a note above it. Copy this note to start your own applet: it uses every part of the format.

# Manifest
```json
{
  "files": {
    "note": { "type": "md", "access": "read" },
    "db": { "type": "sqlite", "access": "write", "create": "CREATE TABLE item (id INTEGER PRIMARY KEY, title TEXT, done INTEGER)" }
  },
  "options": { "limit": "number?" }
}
```

```ts
// Turns the files into what the code receives. It runs again when a file changes.
export default async ({ note, db }, { limit = 100 }) => ({
  // a value
  heading: note.properties.title ?? "To do",
  items: await db.query("SELECT id, title, done FROM item ORDER BY done, id LIMIT ?", [limit]),
  // a function that changes a file
  add: (title) => db.run("INSERT INTO item (title, done) VALUES (?, 0)", [title]),
  toggle: (id) => db.run("UPDATE item SET done = 1 - done WHERE id = ?", [id]),
  // or pass the file itself:  db
});
```

# Code
```tsx
import { useState } from "react";

export default function Todo({ heading, items, add, toggle }) {
  const [text, setText] = useState(""), [error, setError] = useState("");
  const failed = (e) => setError(e.message);
  return (
    <form className="todo" onSubmit={(e) => { e.preventDefault(); if (text.trim()) add(text.trim()).then(() => setText(""), failed); }}>
      <strong>{heading}</strong>
      {error && <p className="applet-error">{error}</p>}
      {items.map((item) => (
        <label key={item.id} data-done={!!item.done}><input type="checkbox" checked={!!item.done} onChange={() => toggle(item.id).catch(failed)} />{item.title}</label>
      ))}
      <input value={text} placeholder="Add and press Enter" onChange={(e) => setText(e.target.value)} />
    </form>
  );
}
```

```css
.todo { display: grid; gap: .5em; justify-items: start; }
.todo label { display: flex; gap: .5em; }
.todo [data-done=true] { color: var(--text-muted); text-decoration: line-through; }
```
