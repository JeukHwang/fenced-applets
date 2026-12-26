# Purpose
A list you can add to, search, change and delete from, kept in a SQLite file. Copy it for anything that is a list: contacts, books, equipment, plants.

# Manifest
```json
{
  "files": { "db": { "type": "sqlite", "access": "write", "create": "CREATE TABLE contact (id INTEGER PRIMARY KEY, name TEXT, email TEXT, note TEXT)" } },
  "options": { "title": "text?" }
}
```

```ts
export default async ({ db }, { title = "" }) => ({
  title,
  contacts: await db.query("SELECT id, name, email, note FROM contact ORDER BY name COLLATE NOCASE, id"),
  add: (c) => db.run("INSERT INTO contact (name, email, note) VALUES (?, ?, ?)", [c.name, c.email, c.note]),
  save: (c) => db.run("UPDATE contact SET name = ?, email = ?, note = ? WHERE id = ?", [c.name, c.email, c.note, c.id]),
  remove: (id) => db.run("DELETE FROM contact WHERE id = ?", [id]),
});
```

# Code
```tsx
import { useState } from "react";

const EMPTY = { name: "", email: "", note: "" }, FIELDS = [["name", "Name"], ["email", "Email"], ["note", "Note"]];

function Fields({ value, onChange }) {
  return FIELDS.map(([key, label]) => <input key={key} aria-label={label} placeholder={label} value={value[key] ?? ""} onChange={(e) => onChange({ ...value, [key]: e.target.value })} />);
}

export default function Contacts({ title, contacts, add, save, remove }) {
  const [draft, setDraft] = useState(EMPTY), [edit, setEdit] = useState(null), [sure, setSure] = useState(null), [find, setFind] = useState(""), [error, setError] = useState("");
  const shown = contacts.filter((c) => FIELDS.some(([key]) => String(c[key] ?? "").toLowerCase().includes(find.toLowerCase())));
  const submit = (work, then) => (e) => { e.preventDefault(); setError(""); work().then(then, (x) => setError(x.message)); };
  return (
    <>
      <header><b>{title}</b><span>{shown.length} of {contacts.length}</span><input type="search" placeholder="Search" value={find} onChange={(e) => setFind(e.target.value)} /></header>
      {error && <p className="applet-error">{error}</p>}
      <form className="row" aria-label="New" onSubmit={submit(() => add(draft), () => setDraft(EMPTY))}>
        <Fields value={draft} onChange={setDraft} /><span className="buttons"><button className="mod-cta" disabled={!draft.name.trim()}>Add</button></span>
      </form>
      {shown.map((c) => (edit?.id === c.id ? (
        <form key={c.id} className="row" aria-label={`Edit ${c.name}`} onSubmit={submit(() => save(edit), () => setEdit(null))}>
          <Fields value={edit} onChange={setEdit} /><span className="buttons"><button className="mod-cta">Save</button><button type="button" onClick={() => setEdit(null)}>Cancel</button></span>
        </form>
      ) : (
        <div key={c.id} className="row" data-id={c.id}>
          <b>{c.name}</b><span>{c.email}</span><small>{c.note}</small>
          <span className="buttons">
            {sure === c.id
              ? <><button onClick={() => remove(c.id).then(() => setSure(null), (x) => setError(x.message))}>Delete for good</button><button onClick={() => setSure(null)}>Keep</button></>
              : <><button aria-label={`Change ${c.name}`} onClick={() => setEdit(c)}>Edit</button><button aria-label={`Delete ${c.name}`} onClick={() => setSure(c.id)}>Delete</button></>}
          </span>
        </div>
      )))}
      {!contacts.length && <p>Nobody here yet.</p>}
    </>
  );
}
```

```css
header { display: flex; flex-wrap: wrap; align-items: baseline; gap: .25em 1em; margin-bottom: .75em; }
header span { margin-right: auto; color: var(--text-muted); font-size: .85em; }
.row { display: grid; grid-template-columns: 1.2fr 1.6fr 1.6fr auto; align-items: center; gap: .6em; padding: .4em 0; border-bottom: 1px solid var(--background-modifier-border); font-size: .95em; }
.row > * { min-width: 0; overflow-wrap: anywhere; }
.buttons { display: flex; justify-content: flex-end; gap: .3em; min-width: 8.5em; }
button:disabled { opacity: .5; }
```
