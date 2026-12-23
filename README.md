# Fenced Applets

An Obsidian plugin that runs a note as a small React app, in a closed sandbox, over the SQLite and Markdown files you choose.

![A to-do list, a bar chart and a table, each drawn from a file in the vault](docs/screenshot.png)

One note is one app. It says what it is for, which files it wants, and how to draw them. There is no build step, no server and no internet.

## Use an applet

Copy a note from [`examples/`](examples) into your vault, then put a block in any note:

````
```applet
component: Table
db: data/shop.sqlite
sql: SELECT name, price FROM item
```
````

`component` is the name of the applet's note (or its path, if two notes share the name). The other lines are what its manifest asks for. The first time, the plugin lists the files and asks. It asks again when the code, the manifest or the files change, and for an applet that can write, when its options change. Editing the purpose or the data does not ask.

## Write an applet

A note with three headings. [`examples/Todo.md`](examples/Todo.md) uses every part and is a good one to copy.

| Heading | Holds |
|---|---|
| `# Purpose` | Plain text. |
| `# Manifest` | A `json` block: the files and options. Then, if you want, a `ts` block: a function that turns them into params. |
| `# Code` | A `tsx` block: `export default` a React component that takes the params. Then, if you want, a `css` block. |

**The json block**

```json
{
  "files": {
    "db": { "type": "sqlite", "access": "write", "create": "CREATE TABLE item (id INTEGER PRIMARY KEY, title TEXT)" },
    "note": { "type": "md", "access": "read" }
  },
  "options": { "limit": "number?" }
}
```

- `type` is `sqlite` or `md`. `access` is `read` or `write`.
- `create` is optional: SQL that makes the database if it is missing.
- An option is `text`, `number` or `boolean`. A `?` at the end means it may be left out.

**The ts block** gets the files and the options, and returns the params. It runs again when a file changes. Without it, the code gets the files and options as they are.

```ts
export default async ({ db }, { limit = 100 }) => ({
  items: await db.query("SELECT * FROM item LIMIT ?", [limit]),              // a value
  add: (title) => db.run("INSERT INTO item (title) VALUES (?)", [title]),    // a function that changes a file
});
```

| File | Has |
|---|---|
| `sqlite` | `query(sql, values?)` gives rows as objects. `run(sql, values?)` changes the file. |
| `md` | `text`, `properties`, `set({ key: value })` (`null` removes a key), `write(text)` (keeps the properties). |

**The tsx block** can import `react` and other applet notes (`import { sum } from "./money-math"`), nothing else. Obsidian's theme variables work, and so does `.theme-dark`.

## Limits

- A database is read and written whole. A few megabytes is fine; 50 MB is slow.
- A query may take 10 seconds and give 100,000 rows. With values, `run` takes one statement. A script that fails halfway saves nothing.
- Nothing is saved over a change made by something else in the meantime, or while another program has the database open.
- Before an applet changes a database, a copy is kept: one an hour, five for each file. Restore them in the plugin's settings. For notes, use Obsidian's own File recovery.
- An applet with an endless loop freezes Obsidian. After a restart it is not started again by itself.
- Not tried on a phone yet.

What the sandbox stops, and what it does not: [`SECURITY.md`](SECURITY.md).

## What this will not do

Internet access, npm packages, folders of files, access to Obsidian or to other plugins, or a looser sandbox for one applet that does not work in it.

## Install

Put `main.js`, `manifest.json` and `styles.css` in `<vault>/.obsidian/plugins/fenced-applets/`, restart Obsidian, and turn on **Fenced Applets** in Settings → Community plugins.

## Develop

`npm install`, then `npm run check`, `npm run lint`, `npm run build` and `npm test` (once: `npx playwright install chromium`). `main.js` is committed, so build before a commit. The lint has two known errors, both for the one `new Function` in `src/frame.tsx`: running the code of a note is what this plugin is for, and it happens only inside the sandbox.

| File | Does |
|---|---|
| `src/note.ts` | The note format, and `judge()`: may this applet do this? |
| `src/compile.ts` | Turns a note, and the notes it imports, into JavaScript. |
| `src/approvals.ts` | What you said yes to, on this device. |
| `src/view.ts` | One block on screen: asks, opens the sandbox, answers its requests. |
| `src/sandbox.ts`, `src/frame.tsx` | The closed page, and what runs in it. |
| `src/files.ts`, `src/sql.worker.ts` | Reads and writes the vault. SQLite runs in a worker. |
