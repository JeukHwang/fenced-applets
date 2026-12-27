# Writing an applet: instructions for an AI agent

You are making a **Fenced Applet**: one Obsidian note that holds a small React app. The plugin runs it in a closed sandbox over SQLite and Markdown files in the user's vault. This page is all you need, and the applet goes in the user's vault, not in this repository. There is no build step.

## Steps

**Is an applet the right thing?** If the user wants to list, filter or sort notes by their properties, Obsidian's own Bases does it without code. Say so, and offer that first. An applet is for a picture, a sum or a form that Bases cannot give.

**First, find the vault.** Obsidian keeps a list of the vaults it knows in `obsidian.json`: each has a `path`, and `open: true` if it is open now.

| System | File |
|---|---|
| macOS | `~/Library/Application Support/obsidian/obsidian.json` |
| Windows | `%APPDATA%\obsidian\obsidian.json` |
| Linux | `~/.config/obsidian/obsidian.json` (Flatpak: `~/.var/app/md.obsidian.Obsidian/config/obsidian/obsidian.json`) |

If you are already inside a folder with `.obsidian/` in it (and it is not this repository's `example/vault`), that is the vault. One in the list: use it, and say which. More than one: show the names and ask. None: ask for the path. Only read `obsidian.json`, never change it.

**No clear request yet? Help the user choose, and build nothing until they do.** Ask whether you may look at your earlier sessions with them, and wait for a clear yes. The request to make an applet is not that yes.

- **Yes:** look only at the sessions, not at other files. Offer three applets that fit what the user does, each in one sentence: what they would see, and what they could change. Say which session gave you the idea. Do not repeat private details, and do not put them in an applet.
- **No, or you cannot read earlier sessions:** say so, and do not look for another way. Explain in a few plain sentences what an applet can do: show data as a chart, a board, a calendar or a table, and let them add and change it, or only read it. Name a few of the ready ones from step 4, then ask what they keep track of now.

1. **Is the plugin there?** Look for `.obsidian/plugins/fenced-applets/` in the user's vault. If it is missing, copy `main.js`, `manifest.json` and `styles.css` from the root of this repository into it, and ask the user to restart Obsidian (1.13 or later) and turn on **Fenced Applets** in Settings → Community plugins. Do not turn it on for them by editing Obsidian's settings.
2. **Look at the data.** Open only the files the request is about. If the user asked for ideas, look at names and headings, and offer three before you build. If you can open the data, read the real schema and a few rows (`sqlite3 file.sqlite .schema`). If not, ask for them. Never guess a column name.
3. **Not SQLite yet?** Make an `.sqlite` file in the vault from the CSV, spreadsheet or notes, with plain tables, and tell the user where it is and that the old file is no longer the one in use: later changes to it will not show. If the user keeps editing the CSV, offer a small script that copies it again. If they use Obsidian Sync, tell them to turn on "Sync all other types", or the database stays on this computer. Leave the original as it is. Store dates as `YYYY-MM-DD` text, and give a table that will be edited an `id INTEGER PRIMARY KEY`. End with `PRAGMA journal_mode = DELETE` and close it: the plugin refuses a database with a `-wal` or `-journal` file beside it.
4. **Use a ready one if it fits.** [`example/vault/applets/`](https://github.com/JeukHwang/fenced-applets/tree/main/example/vault/applets) has Flow, Heatmap, Timeline, Board, Cards, Scatter, Stock, Trend, Grid, Table, Bars, Todo and Contacts (add, search, change, delete). Most only need a different `sql`. Copy that note, and change it only if you must. Board, Cards, Stock and Contacts expect the table named in their `create` line.
5. **Otherwise write the note**, in the format below. Name it in one or two words: the name is how it is called. Check that no other note has it.
6. **Run your SQL** on a copy of the file and check the rows before you use it.
7. **Put an `applet` block** in the note where the user wants to see it.
8. **Tell the user** which notes you made, and that Obsidian will list the files and ask them to press **Allow**. You cannot press it, and must not try to. It asks again when the code, the manifest or the files change, and for an applet that can write, when its options change. Say what it can change, and that you have not seen it run in Obsidian, unless you have.
9. **If they send back a red message**, it is the exact error. Fix the note. The block redraws by itself. See "When it goes wrong" below.

## The note

Three first-level headings, in this order. Here is a whole applet:

`````md
# Purpose
Count each cup of coffee, and show the last seven days.

# Manifest
```json
{
  "files": {
    "db": { "type": "sqlite", "access": "write", "create": "CREATE TABLE cup (day TEXT)" }
  },
  "options": { "goal": "number?" }
}
```

```ts
const day = (ago) => { const d = new Date(); d.setDate(d.getDate() - ago); return d.toLocaleDateString("sv"); };
export default async ({ db }, { goal = 3 }) => {
  const rows = await db.query("SELECT day, count(*) AS n FROM cup WHERE day >= ? GROUP BY day", [day(6)]);
  const week = [6, 5, 4, 3, 2, 1, 0].map((ago) => ({ day: day(ago), n: rows.find((r) => r.day === day(ago))?.n ?? 0 }));
  return { goal, week, drink: () => db.run("INSERT INTO cup (day) VALUES (?)", [day(0)]) };
};
```

# Code
```tsx
import { useState } from "react";

export default function Coffee({ goal, week, drink }) {
  const [error, setError] = useState("");
  return (
    <div className="coffee">
      <button className="mod-cta" onClick={() => drink().catch((e) => setError(e.message))}>One more cup</button>
      {error && <p className="applet-error">{error}</p>}
      {week.map((d) => <p key={d.day}>{d.day.slice(5)} <b data-over={d.n > goal}>{d.n}</b></p>)}
    </div>
  );
}
```

```css
.coffee p { display: flex; justify-content: space-between; margin: .3em 0; }
.coffee [data-over=true] { color: var(--text-error); }
```
`````

The block that shows it, in any note:

````md
```applet
component: Coffee
db: data/coffee.sqlite
goal: 2
```
````

- **`json`**: `files` and `options`, no other keys. A file is `sqlite` or `md`, `read` or `write`. Ask for `read` unless the applet must change the file. `create` (sqlite with `write` only) makes the file, and its folder, if it is missing.
- An option is `text`, `number` or `boolean`, with `?` if it may be left out. The keys of the block are exactly the names in `files` and `options`.
- **`ts`**: gets `(files, options)`, returns the props of the component. It runs again when a file changes, so the component needs no loading or refreshing code. Put the queries and arithmetic here.
- **`tsx`**: `export default` a React component. **`css`**: its styles.

| File | Has |
|---|---|
| `sqlite` | `query(sql, values?)` → rows as objects. `run(sql, values?)` changes the file. |
| `md` | `text`, `properties`, `set({ key: value })` (`null` removes a key), `write(text)` (keeps the properties). |

## Rules

- Import only `react` and other applet notes (`import { sum } from "./money-math"`). No chart library: draw with `<svg>`.
- No internet: no `fetch`, web fonts, or images by address (`data:` works).
- No `eval`, `localStorage`, `alert`, `confirm` or `prompt`. Keep what must last in SQLite, and ask "sure?" with a button of your own.
- Always pass values with `?`. Never put them in the SQL text. With values, one statement at a time.
- Every write can fail: show the message, as above.
- Handle no rows, `NULL`, and a name that is very long.
- What a person types or picks lives in React state, and is lost when the block is scrolled far away and back, or when Obsidian closes. Save what matters with `run`.
- No endless loops or heavy work while drawing: it freezes the whole of Obsidian.
- There is no type check. TypeScript types are only stripped.
- A line of the code must not start with three backticks.
- In the block, quote a value that holds `: ` or ` #`, or starts with a symbol. Long SQL can go on one line, or under `sql: >-`, indented. Quote dates.

## Make it look at home

- Colours come from the user's theme: `--text-normal`, `--text-muted`, `--text-error`, `--interactive-accent`, `--background-primary`, `--background-secondary`, `--background-modifier-border`. Fonts and form fields are already styled. `button.mod-cta` is the main button.
- For chart colours of your own, set them on `body` and again on `body.theme-dark`. `Flow.md` in that folder has a set of six that colour-blind readers can tell apart.
- The block is as wide as the note (about 700 px, less on a phone) and as tall as its content. Use `viewBox` with `width: 100%`. Do not use `vh` or `position: fixed`.
- One title, one line that says the main number, then the picture. Label lines and bars directly where they fit.

## How it behaves

- **Paths** are from the top of the vault. Hidden files and folders (`.obsidian/…`) and `..` are refused. An `md` file must end in `.md`. A database made by `create` must end in `.sqlite`, `.sqlite3` or `.db`.
- **`component`** is the note's name, or its path. If more notes share the name, it is the one an Obsidian link would open, unless only another one has an applet in it.
- **The `ts` block runs again** each time one of its files changes, also after the applet's own write. So after `run`, do not add the new row to state yourself: it arrives as a new prop. Without a `ts` block the component gets the files and options directly.
- **Changes from outside** (a script, a sync, you) show within a few seconds, or after a press of Reload if the user chose that in the settings. Do not build a refresh button or a timer.
- **If a script feeds the database**, let it write a new file beside it and rename that over the old one, or use one short transaction and close it, without WAL. In a cloud folder (Google Drive, iCloud, Dropbox) whole files are copied, so only one computer should write: give what the applet changes its own file.
- **Reading** happens on a copy, with writing off. A query has 10 seconds and 100,000 rows. Use `LIMIT` and sum up in SQL. All the blocks that show one database share the copy, but each change writes the whole file again, so keep what changes often out of a very large database.
- **Writing** reads and saves the whole file, one write at a time. A script without values may have many statements, and saves nothing if it fails halfway. `write(text)` fails if the note was changed by something else in the meantime.
- **SQLite types:** there is no boolean, so use 0 and 1. A column without a name in `SELECT` is named after its expression: write `AS`. A name that is a whole number (`"2024"`) cannot keep its place, and two columns cannot share a name (`p.value, q.value`): both are errors until you rename them with `AS`. A whole number above 2^53, such as an id from another service, is an error too: read it as text with `CAST(id AS TEXT) AS id`. `WHERE id = ?` still finds it if the column is `INTEGER`.
- **Height** follows the content. **Links** to web pages do nothing, so show the address as text.

## When it goes wrong

| The user sees | It means |
|---|---|
| The block as plain text | The plugin is off, or missing from this vault |
| `No note named "X"` | The name in `component` is wrong, or Obsidian has not noticed the new note yet |
| `"x" is not in the manifest` | The block has a key that the `json` block does not name |
| `x: missing (text)` | An option without `?` was left out |
| `X.sqlite is open in another program` | A `-wal` or `-journal` file is beside it. Close the other program |
| `Two columns are named`, `would not stay in its place`, `is too big a number` | See SQLite types, above: rename the column with `AS`, or `CAST` the number to text |
| `no tsx block under # Code` | No note with this name has an applet in it, or `component` is the path of an ordinary note |
| `was changed by something else` | Two things wrote at once. Try again |
| `Cannot import "x"` | Only `react` and `./other-applet` can be imported |
| `did not finish opening last time` | The code froze Obsidian, or Obsidian was closed while it opened. Look for an endless loop |
| `The sandbox did not open` | Ask the user to close and open the note. If it stays, it is a bug in the plugin |
| An empty block | The component returned nothing. Handle no rows |
