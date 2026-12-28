// The plugin in the real Obsidian app: opens a copy of example/vault, uses it as a person would, and checks the files on disk.
//   npm run e2e                    all tests
//   npm run e2e -- crud settings   only tests whose name has one of these words
//   npm run e2e -- --keep          leave Obsidian open at the end
// OBSIDIAN is the path of the app if it is not in the usual place. Your own Obsidian and vaults are not touched: this one has its own settings folder.
// Results: test/out/e2e/report.json, report.md and pictures. The vault that was used is left in test/out/e2e/vault.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import initSqlJs from "sql.js";

const here = fileURLToPath(new URL("../", import.meta.url)), out = path.join(here, "test/out/e2e"), vault = path.join(out, "vault"), user = path.join(out, "user");
const flags = process.argv.slice(2).filter((a) => a.startsWith("--")), words = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const APP = process.env.OBSIDIAN ?? { darwin: "/Applications/Obsidian.app/Contents/MacOS/Obsidian", win32: path.join(process.env.LOCALAPPDATA ?? "", "Programs/Obsidian/Obsidian.exe") }[process.platform] ?? "/opt/Obsidian/obsidian";
if (!fs.existsSync(APP)) { console.error(`Obsidian is not at ${APP}. Set OBSIDIAN to its path.`); process.exit(2); }

const S = await initSqlJs(), at = (file) => path.join(vault, file), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rows = (file, sql, values = []) => { const db = new S.Database(fs.readFileSync(at(file))), s = db.prepare(sql), all = []; s.bind(values); while (s.step()) all.push(s.getAsObject()); db.close(); return all; };
/** Another program changes the database. `how`: in place, or as a new file renamed over the old one. */
function change(file, sql, how = "place") {
  const db = new S.Database(fs.existsSync(at(file)) ? fs.readFileSync(at(file)) : undefined); db.exec(sql);
  const to = how === "replace" ? at(`${file}.tmp`) : at(file); fs.writeFileSync(to, db.export()); if (how === "replace") fs.renameSync(to, at(file)); db.close();
}
async function until(what, test, ms = 15000) { const end = Date.now() + ms; let last; while (Date.now() < end) { try { if (await test()) return; } catch (e) { last = e; } await sleep(100); } throw new Error(`Waited ${ms / 1000} s: ${what}${last ? ` (${last.message.split("\n")[0]})` : ""}`); }

let app, browser, page, version = "";
async function start() {
  const port = await new Promise((yes) => { const s = net.createServer().listen(0, "127.0.0.1", () => { const { port } = s.address(); s.close(() => yes(port)); }); });
  app = spawn(APP, [`--remote-debugging-port=${port}`, `--user-data-dir=${user}`, ...(process.platform === "linux" ? ["--no-sandbox"] : [])], { stdio: "ignore" });
  await until("Obsidian starts", async () => (browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`)), 60000);
  await until("the vault opens", async () => { page = browser.contexts()[0].pages().find((p) => p.url().startsWith("app://obsidian.md")); return page && (await page.evaluate(() => !!window.app?.workspace?.layoutReady)); }, 60000);
  page.setDefaultTimeout(15000);
  page.on("pageerror", (e) => { if (/fenced-applets/.test(e.stack ?? "")) problems.push(e.message); });
}
async function stop() {
  const ended = new Promise((r) => app.once("exit", r));
  await page.evaluate(() => window.close()).catch(() => {});
  if (await Promise.race([ended.then(() => false), sleep(5000).then(() => true)])) app.kill();
  await Promise.race([ended, sleep(5000)]); await browser.close().catch(() => {});
}

const problems = [], F = "```";
/** Open a note in reading view. With `text`, write it first. */
async function open(note, text, mode = "preview") {
  if (text !== undefined) { fs.mkdirSync(path.dirname(at(note)), { recursive: true }); fs.writeFileSync(at(note), text); await until(`Obsidian sees ${note}`, () => page.evaluate((n) => !!window.app.vault.getFileByPath(n), note)); }
  await page.evaluate(async ([n, m]) => { const { workspace, vault } = window.app; await workspace.getLeaf(false).openFile(vault.getFileByPath(n), { state: { mode: m, source: false } }); }, [note, mode]);
  await until(`${note} is open`, () => page.evaluate((n) => window.app.workspace.getActiveFile()?.path === n, note));
}
const block = (body) => `${F}applet\n${body}\n${F}\n`;
const boxes = () => page.locator(".workspace-leaf.mod-active .markdown-preview-view .block-language-applet, .workspace-leaf.mod-active .markdown-source-view .block-language-applet").filter({ visible: true });
const inside = (box = boxes().first()) => box.locator("iframe.fenced-applet-frame").contentFrame().locator("iframe").contentFrame();
async function allow(box = boxes().first()) { await box.locator("button.mod-cta, iframe").first().waitFor({ state: "attached" }); if (await box.locator("button.mod-cta").count()) await box.locator("button.mod-cta").click(); await box.locator("iframe").waitFor({ state: "attached" }); return inside(box); }
/** A note of its own with one block, allowed and drawn. */
async function show(name, body, before = "", after = "") { await open(`E2E/${name}.md`, `${before}${block(body)}${after}`); const f = await allow(); await f.locator("#root > *").first().waitFor(); return f; }
const scroller = ".workspace-leaf.mod-active .markdown-preview-view";
const scroll = (to) => page.evaluate(([s, y]) => { document.querySelector(s).scrollTop = y; }, [scroller, to]);
async function settings(work) {
  await page.evaluate(() => { window.app.setting.open(); window.app.setting.openTabById("fenced-applets"); });
  let tab;  // since 1.16 the settings may be a window of their own
  await until("the settings open", async () => { for (const p of browser.contexts()[0].pages()) { const t = p.locator(".vertical-tab-content").last(); if (await t.getByText("Update applets by themselves").isVisible().catch(() => false)) return (tab = t); } });
  try { return await work(tab); } finally { await page.evaluate(() => window.app.setting.close()); }
}
const row = (tab, name) => tab.locator(".setting-item").filter({ hasText: name });

/** Nothing is cut off, and no scroll bar takes room. */
const fit = (box) => inside(box).locator("html").evaluate((e) => e.scrollHeight <= window.innerHeight + 1 && e.clientWidth === window.innerWidth, null, { timeout: 2000 });
async function fits(box = boxes().first()) { await until("the block is as tall as its content", () => fit(box)); }
/** The blocks in the page now, each by a mark of its own: Obsidian takes blocks out and puts them back, so "the third block" may soon be another one. */
async function marked() { const ids = await boxes().evaluateAll((all) => all.map((b) => (b.dataset.e2e ??= crypto.randomUUID()))); return ids.map((id) => page.locator(`[data-e2e="${id}"]`)); }

const tests = [];
const test = (name, run) => tests.push({ name, run });

test("the plugin is on, and is this build", async () => {
  const got = await page.evaluate(() => { const p = window.app.plugins.plugins["fenced-applets"]; return p && p.manifest.version; });
  assert.equal(got, JSON.parse(fs.readFileSync(path.join(here, "manifest.json"), "utf8")).version);
});

test("gallery: every block asks, then draws, and is still there after scrolling", async () => {
  const wanted = [...fs.readFileSync(at("Gallery.md"), "utf8").matchAll(/^component: (\w+)$/gm)].map((m) => m[1]), seen = new Map();
  await open("Gallery.md");
  const pass = async (round) => {
    const height = () => page.evaluate((s) => document.querySelector(s).scrollHeight, scroller);
    for (let y = 0; y < (await height()); y += 350) {
      await scroll(y); await sleep(250);
      for (const box of await marked()) {
        if (await box.locator("button.mod-cta").count().catch(() => 0)) await box.locator("button.mod-cta").click().catch(() => {});
        if (await box.locator("iframe").count().catch(() => 0)) {
          const root = inside(box).locator("#root");
          await root.locator(":scope > *").first().waitFor({ timeout: 8000 }).catch(() => {});
          const text = await root.innerText({ timeout: 2000 }).catch(() => ""), error = await inside(box).locator(".applet-error").count().catch(() => 0);
          if (text) await until(`the block "${text.split("\n")[0]}" is as tall as its content, or out of the page`, async () => !(await box.count()) || (await fit(box)));
          if (text) seen.set(`${round}:${text.split("\n")[0]}`, error);
        }
      }
    }
  };
  await pass(1); await scroll(0); await sleep(500); await pass(2);
  const drawn = (round) => [...seen.keys()].filter((k) => k.startsWith(`${round}:`)).length;
  assert.ok(drawn(1) >= wanted.length, `${drawn(1)} of ${wanted.length} drew the first time`); assert.ok(drawn(2) >= wanted.length, `${drawn(2)} of ${wanted.length} drew after scrolling`);
  assert.deepEqual([...seen].filter(([, e]) => e).map(([k]) => k), []);
});

const CONTACTS = "component: Contacts\ndb: data/crud.sqlite\ntitle: Test people", crud = (sql, v) => rows("data/crud.sqlite", sql, v);
const fill = async (f, form, values) => { for (const [k, v] of Object.entries(values)) await f.getByRole("form", { name: form }).getByLabel(k, { exact: true }).fill(v); };
test("crud: create", async () => {
  fs.rmSync(at("data/crud.sqlite"), { force: true });
  const f = await show("Crud", CONTACTS); await f.getByText("Nobody here yet.").waitFor(); assert.ok(fs.existsSync(at("data/crud.sqlite")), "the database is made");
  for (const [Name, Email, Note] of [["Zoe", "zoe@example.com", "first"], ["김하늘", "sky@example.com", "한글, 😀"], ["Robert'); DROP TABLE contact;--", "", "quotes \" and '"]]) { await fill(f, "New", { Name, Email, Note }); await f.getByRole("button", { name: "Add" }).click(); await f.locator(".row b", { hasText: Name }).waitFor(); }
  assert.deepEqual(crud("SELECT name, note FROM contact ORDER BY id"), [{ name: "Zoe", note: "first" }, { name: "김하늘", note: "한글, 😀" }, { name: "Robert'); DROP TABLE contact;--", note: "quotes \" and '" }]);
});
test("crud: read and search", async () => {
  const f = await show("Crud", CONTACTS); await f.getByText("3 of 3").waitFor();
  await f.getByPlaceholder("Search").fill("하늘"); await f.getByText("1 of 3").waitFor(); assert.equal(await f.locator(".row[data-id]").count(), 1);
  await f.getByPlaceholder("Search").fill(""); await f.getByText("3 of 3").waitFor();
});
test("crud: update, and cancel changes nothing", async () => {
  const f = await show("Crud", CONTACTS);
  await f.getByLabel("Change Zoe").click(); await fill(f, "Edit Zoe", { Name: "nobody" }); await f.getByRole("button", { name: "Cancel" }).click(); await f.locator(".row b", { hasText: "Zoe" }).waitFor();
  await f.getByLabel("Change Zoe").click(); await fill(f, "Edit Zoe", { Name: "Zoë Quinn", Email: "zoe@example.org" }); await f.getByRole("button", { name: "Save" }).click(); await f.locator(".row b", { hasText: "Zoë Quinn" }).waitFor();
  assert.deepEqual(crud("SELECT name, email, note FROM contact WHERE id = 1"), [{ name: "Zoë Quinn", email: "zoe@example.org", note: "first" }]); assert.equal(crud("SELECT id FROM contact").length, 3);
});
test("crud: delete asks first, and removes one row", async () => {
  const f = await show("Crud", CONTACTS);
  await f.getByLabel("Delete Robert").click(); await f.getByRole("button", { name: "Keep" }).click(); assert.equal(crud("SELECT id FROM contact").length, 3);
  await f.getByLabel("Delete Robert").click(); await f.getByRole("button", { name: "Delete for good" }).click(); await f.getByText("2 of 2").waitFor(); assert.deepEqual(crud("SELECT id FROM contact ORDER BY id").map((r) => r.id), [1, 2]);
});
test("crud: still there after Obsidian restarts, without asking again", async () => {
  await stop(); await start(); await open("E2E/Crud.md"); await boxes().first().locator("iframe").waitFor({ state: "attached" });
  await inside().getByText("Zoë Quinn").waitFor(); assert.equal(await boxes().first().locator("button.mod-cta").count(), 0);
});

test("markdown: an applet reads and changes a note, and keeps its properties", async () => {
  fs.writeFileSync(at("E2E/Target.md"), "---\ntitle: Old\nkeep: yes\n---\nbody one\n");
  fs.writeFileSync(at("applets/E2ENote.md"), `# Purpose\nx\n# Manifest\n${F}json\n{ "files": { "note": { "type": "md", "access": "write" } } }\n${F}\n# Code\n${F}tsx\nexport default ({ note }) => <><i>{note.properties.title}|{note.text.trim()}</i><button onClick={() => note.set({ title: "New" })}>set</button><button onClick={() => note.write("body two\\n")}>write</button></>;\n${F}\n`);
  await until("Obsidian sees the notes", () => page.evaluate(() => !!window.app.vault.getFileByPath("applets/E2ENote.md") && !!window.app.vault.getFileByPath("E2E/Target.md")));
  const f = await show("Note", "component: E2ENote\nnote: E2E/Target.md"); await f.getByText("Old|body one").waitFor();
  await f.getByText("set", { exact: true }).click(); await f.getByText("New|body one").waitFor(); await f.getByText("write", { exact: true }).click(); await f.getByText("New|body two").waitFor();
  assert.match(fs.readFileSync(at("E2E/Target.md"), "utf8"), /^---\ntitle: New\nkeep: yes\n---\nbody two\n$/);
});

const live = async () => { fs.rmSync(at("data/live.sqlite"), { force: true }); change("data/live.sqlite", "CREATE TABLE contact (id INTEGER PRIMARY KEY, name TEXT, email TEXT, note TEXT); INSERT INTO contact (name) VALUES ('one')"); await until("Obsidian sees the database", () => page.evaluate(() => !!window.app.vault.getFileByPath("data/live.sqlite"))); return show("Live", "component: Contacts\ndb: data/live.sqlite"); };
const named = (f, name) => f.locator(".row b", { hasText: new RegExp(`^${name}$`) }).waitFor();
test("updates: another program changes the file, and the block follows", async () => {
  const f = await live(); await named(f, "one"); await f.getByRole("form", { name: "New" }).getByLabel("Note").fill("typing");
  change("data/live.sqlite", "UPDATE contact SET name = 'two'"); await named(f, "two"); assert.equal(await f.getByRole("form", { name: "New" }).getByLabel("Note").inputValue(), "typing");
  change("data/live.sqlite", "UPDATE contact SET name = 'three'", "replace"); await named(f, "three");
  fs.writeFileSync(at("data/live.sqlite-wal"), "busy"); change("data/live.sqlite", "UPDATE contact SET name = 'four'"); await sleep(4000); await named(f, "three"); fs.rmSync(at("data/live.sqlite-wal")); await named(f, "four");
});
test("settings: a Reload button for all files, and for one", async () => {
  const f = await live(), bar = boxes().first().locator(".fenced-applet-changed"), auto = (tab) => row(tab, "Update applets by themselves").locator(".checkbox-container");
  await named(f, "one");  // before updates are turned off, or the block keeps what the test before left
  await settings((tab) => auto(tab).click()); change("data/live.sqlite", "UPDATE contact SET name = 'two'"); await bar.getByText("data/live.sqlite changed.").waitFor(); await named(f, "one"); await bar.getByText("Reload").click(); await named(f, "two"); assert.equal(await bar.count(), 0);
  await settings((tab) => row(tab, "data/live.sqlite").locator("select").first().selectOption("auto")); change("data/live.sqlite", "UPDATE contact SET name = 'three'"); await named(f, "three");
  await settings(async (tab) => { await auto(tab).click(); await row(tab, "data/live.sqlite").locator("select").first().selectOption("default"); });
  assert.deepEqual(JSON.parse(fs.readFileSync(at(".obsidian/plugins/fenced-applets/data.json"), "utf8")), { auto: true, files: {} });
});
test("settings: revoke asks again", async () => {
  await live(); await settings((tab) => tab.locator(".setting-item").filter({ hasText: "data/live.sqlite (write)" }).getByText("Revoke").click());
  await boxes().first().getByText("to use:").waitFor(); assert.equal(await boxes().first().locator("iframe").count(), 0);
});
test("settings: restore a database from before a change", async () => {
  const f = await live(); await f.getByLabel("Delete one").click(); await f.getByRole("button", { name: "Delete for good" }).click(); await f.getByText("Nobody here yet.").waitFor();
  await settings((tab) => tab.locator(".setting-item").filter({ hasText: "data/live.sqlite" }).getByText("Restore").first().click()); await until("the row is back", () => rows("data/live.sqlite", "SELECT name FROM contact")[0]?.name === "one"); await named(f, "one");
});

test("scrolling: a block far down a long note comes back each time", async () => {
  const filler = Array.from({ length: 150 }, (_, i) => `Line ${i}\n\n`).join(""), f = await show("Long", "component: Contacts\ndb: data/demo.sqlite", "", filler); await named(f, "Ada Moreau");
  const height = await boxes().first().locator("iframe").evaluate((e) => e.offsetHeight);
  for (let i = 0; i < 3; i++) { await scroll(1e6); await until("it is out of the page", async () => (await boxes().count()) === 0); await scroll(0); await named(inside(), "Ada Moreau"); }
  await sleep(300); await fits(); assert.equal(await boxes().first().locator("iframe").evaluate((e) => e.offsetHeight), height);
});
test("scrolling: a block that fills in while out of sight is as tall as its content", async () => {
  fs.writeFileSync(at("applets/E2ELate.md"), `# Purpose\nx\n# Manifest\n${F}json\n{ "files": {} }\n${F}\n# Code\n${F}tsx\nimport { useEffect, useState } from "react";\nexport default () => { const [full, set] = useState(false); useEffect(() => { const t = setTimeout(() => set(true), 3000); return () => clearTimeout(t); }, []); return full ? <div style={{ height: 300 }}>full</div> : <p>empty</p>; };\n${F}\n`);
  await until("Obsidian sees it", () => page.evaluate(() => !!window.app.vault.getFileByPath("applets/E2ELate.md")));
  await show("Late", "component: E2ELate", "", "\nA line.\n".repeat(60)); await scroll(500);
  const frame = () => page.evaluate(() => { const f = document.querySelector(".workspace-leaf.mod-active .markdown-preview-view iframe.fenced-applet-frame"), r = f?.getBoundingClientRect(); return f && { height: r.height, below: r.bottom }; });
  assert.ok((await frame())?.below < 0, "the block is above what is on screen"); await sleep(4000);
  const { height, below } = await frame(); assert.ok(below < 0, "and still is"); assert.ok(height >= 300, `the frame is ${height} high, its content 300`);
});
test("live preview: the block draws while editing", async () => {
  await open("E2E/Edit.md", `Some text\n\n${block("component: Table\ndb: data/demo.sqlite\nsql: SELECT name FROM contact")}\n`, "source"); const f = await allow(); await f.getByText("4 rows").waitFor();
});
test("errors: say what is wrong, and heal when the note appears", async () => {
  await open("E2E/Error.md", block("component: E2ELater")); await boxes().first().getByText('No note named "E2ELater"').waitFor();
  fs.writeFileSync(at("applets/E2ELater.md"), `# Manifest\n${F}json\n{}\n${F}\n# Code\n${F}tsx\nexport default () => <i>here now</i>;\n${F}\n`); const f = await allow(); await f.getByText("here now").waitFor();
});
test("sandbox: no file that was not named, no write to a read-only file, nothing gets out", async () => {
  const heard = [], server = net.createServer((s) => { heard.push("connection"); s.on("data", (d) => heard.push(d.toString("latin1").split("\r\n")[0])); s.on("error", () => {}); }); await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const url = `http://127.0.0.1:${server.address().port}`;
  fs.writeFileSync(at("applets/E2EEvil.md"), `# Manifest\n${F}json\n{ "files": { "db": { "type": "sqlite", "access": "read" } } }\n${F}\n# Code\n${F}tsx\nimport { useState } from "react";\nexport default ({ db }) => { const [s, set] = useState("-"); const go = async () => { const r = [], t = async (n, f) => { try { await f(); r.push(n); } catch {} };
await t("write", () => db.run("DELETE FROM contact")); await t("fetch", () => fetch("${url}/fetch")); await t("node", () => window.require("fs")); await t("obsidian", () => window.top.app.vault); await t("storage", () => localStorage.length); await t("eval", () => eval("1"));
const i = new Image(); i.src = "${url}/image"; set("worked: " + r.join()); }; return <><p>{s}</p><button onClick={go}>try</button><button onClick={() => { location.href = "${url}/?secret"; }}>leave</button></>; };\n${F}\n`);
  await until("Obsidian sees it", () => page.evaluate(() => !!window.app.vault.getFileByPath("applets/E2EEvil.md")));
  const before = rows("data/demo.sqlite", "SELECT count(*) AS n FROM contact")[0].n, f = await show("Evil", "component: E2EEvil\ndb: data/demo.sqlite");
  await f.getByText("try").click(); await f.getByText("worked:", { exact: true }).waitFor(); await sleep(500); assert.deepEqual(heard, []); assert.equal(rows("data/demo.sqlite", "SELECT count(*) AS n FROM contact")[0].n, before);
  await f.getByText("leave").click(); await sleep(1500); server.close(); assert.deepEqual(heard.filter((h) => h !== "connection"), [], "data got out");
  if (heard.length) console.log("     note: leaving made an empty connection (SECURITY.md, host names)");
});

const sees = (file) => until(`Obsidian sees ${file}`, () => page.evaluate((n) => !!window.app.vault.getFileByPath(n), file));
/** A database of its own, made anew. */
async function data(file, sql) { fs.mkdirSync(path.dirname(at(file)), { recursive: true }); fs.rmSync(at(file), { force: true }); change(file, sql); await sees(file); }
let shows = 0;
/** What an applet draws for a query, or its red message. */
async function draws(component, sql, more = "") {
  const f = await show(`Draws ${++shows}`, `component: ${component}\ndb: data/odd.sqlite\nsql: ${JSON.stringify(sql)}\n${more}`), root = f.locator("#root");
  assert.doesNotMatch(await root.innerHTML(), /NaN|Infinity|undefined/, `${component}: ${sql}`); return { f, text: (await root.innerText()).replace(/\s+/g, " ") };
}
const odd = () => data("data/odd.sqlite", `CREATE TABLE p (id INTEGER PRIMARY KEY, value REAL); CREATE TABLE q (id INTEGER PRIMARY KEY, value REAL); INSERT INTO p VALUES (1, 5), (2, 6); INSERT INTO q VALUES (1, 50), (2, 60);
CREATE TABLE month (m TEXT, "2024" REAL, "2025" REAL); INSERT INTO month VALUES ('Jan', 10, 30), ('Feb', 20, 40); CREATE TABLE big (id INTEGER PRIMARY KEY, name TEXT); INSERT INTO big VALUES (9007199254740993, 'Big'), (9007199254740991, 'Largest safe');
CREATE TABLE v (name TEXT, n); INSERT INTO v VALUES ('up', 15000), ('down', -8000), ('nothing', NULL); CREATE TABLE d (day TEXT, n REAL); INSERT INTO d VALUES ('2026-01-05', 100), ('2026-01-05 18:30:00', 50), ('2026-01-06T09:00', 7), (NULL, 9), ('2026-01-07', NULL)`);

test("files: a new database makes the folders it is in, and so does a restored one", async () => {
  const f = await show("Folders", "component: Contacts\ndb: new folder/한글/people.sqlite"); await f.getByText("Nobody here yet.").waitFor();
  const add = async (name, box) => { await box.getByRole("form", { name: "New" }).getByLabel("Name").fill(name); await box.getByRole("button", { name: "Add" }).click(); await named(box, name); };
  await add("Zoë", f); assert.equal(rows("new folder/한글/people.sqlite", "SELECT name FROM contact")[0].name, "Zoë");
  fs.rmSync(at("new folder"), { recursive: true }); await until("Obsidian sees that it is gone", () => page.evaluate(() => !window.app.vault.getFolderByPath("new folder")));
  await settings((tab) => tab.locator(".setting-item").filter({ hasText: "people.sqlite" }).getByText("Restore").first().click()); await until("it is back", () => fs.existsSync(at("new folder/한글/people.sqlite")));
});
test("queries: a value that would be moved, lost or rounded is an error, not a wrong picture", async () => {
  await odd();
  for (const [sql, says] of [['SELECT m, "2024", "2025" FROM month', 'The column "2024" would not stay in its place'], ["SELECT p.value, q.value FROM p JOIN q USING (id)", 'Two columns are named "value"'], ["SELECT id, name FROM big", '9007199254740993 in "id" is too big']])
    for (const component of ["Table", "Trend"]) assert.match((await draws(component, sql)).text, new RegExp(says));
  assert.match((await draws("Trend", 'SELECT m, "2024" AS "in 2024", "2025" AS "in 2025" FROM month')).text, /^Feb: in 2024 20, in 2025 40/);
  assert.match((await draws("Table", "SELECT p.value AS a, q.value AS b FROM p JOIN q USING (id)")).text, /a b 5 50 6 60/);
  assert.match((await draws("Table", "SELECT CAST(id AS TEXT) AS id, name FROM big ORDER BY big.id")).text, /9007199254740991 Largest safe 9007199254740993 Big/);
  assert.match((await draws("Table", "SELECT id, 1e300 AS far, -5 AS less FROM big WHERE name <> 'Big'")).text, /9007199254740991 1e\+300 -5/);
});
test("names: a note with the applet's name does not hide the applet", async () => {
  await odd(); const others = ["Table.md", "Home/table.md", "zz/Table.md"];
  try {
    for (const n of others) { fs.mkdirSync(path.dirname(at(n)), { recursive: true }); fs.writeFileSync(at(n), "# My table\nJust a note\n"); await sees(n); }
    assert.match((await draws("Table", "SELECT name FROM big")).text, /2 rows/);
    await open("E2E/By path.md", block("component: Home/table\ndb: data/odd.sqlite\nsql: SELECT 1")); await boxes().first().getByText("Home/table.md: no tsx block").waitFor();
  } finally { for (const n of others) fs.rmSync(at(n), { force: true }); await until("they are gone", () => page.evaluate(() => !window.app.vault.getFileByPath("Table.md") && !window.app.vault.getFileByPath("zz/Table.md"))); }
});
test("applets: large and negative numbers stay inside the chart", async () => {
  await odd();
  const inSvg = async (f) => { await sleep(300); assert.deepEqual(await f.locator("svg").evaluate((svg) => { const s = svg.getBoundingClientRect(); return [...svg.querySelectorAll("text, path, circle")].filter((e) => { const r = e.getBoundingClientRect(); return r.left < s.left - 1 || r.right > s.right + 1 || r.top < s.top - 1 || r.bottom > s.bottom + 1; }).map((e) => e.outerHTML); }), []); };
  const t = await draws("Trend", "SELECT name, n FROM v"); assert.match(t.text, /-10,000 0 10,000 20,000/); await inSvg(t.f);
  await inSvg((await draws("Trend", "SELECT name, n * 1000 AS n FROM v")).f); await inSvg((await draws("Trend", "SELECT name, -5 AS n FROM v")).f); await inSvg((await draws("Trend", "SELECT name, 0 AS n FROM v")).f);
  await inSvg((await draws("Scatter", "SELECT n AS a, n * 100 AS b FROM v")).f);
  const b = await draws("Bars", "SELECT name, n FROM v"), [up, down, nothing] = await b.f.locator("i").evaluateAll((all) => all.map((e) => { const r = e.getBoundingClientRect(); return { left: r.left, right: r.right }; }));
  assert.match(b.text, /up 15,000 down -8,000 nothing -/); assert.ok(Math.abs(down.right - up.left) < 1 && down.left < up.left && up.right > up.left, JSON.stringify({ up, down })); assert.equal(nothing.left, nothing.right);
});
test("applets: empty, missing and wrong values", async () => {
  await odd(); const says = async (component, sql, want) => assert.match((await draws(component, sql)).text, want, `${component}: ${sql}`);
  await says("Heatmap", "SELECT day, n FROM d", /^157 on 2 days/); await says("Heatmap", "SELECT 'Monday' AS day, 1 AS n", /"Monday" is not a day/);
  await says("Bars", "SELECT name, n FROM v WHERE 0", /^No rows$/); await says("Bars", "SELECT name, 'x' AS n FROM v", /"x" is not a number/); await says("Trend", "SELECT name, 'x' AS n FROM v", /"x" is not a number/); await says("Scatter", "SELECT 'x' AS a, 1 AS b", /"x" is not a number/);
  await says("Grid", "SELECT 'a' AS r, 'b' AS c, NULL AS n", /^No numbers yet b a/); await says("Grid", "SELECT 'a' AS r, 'b' AS c, 'A+' AS n", /"A\+" is not a number/);
  await says("Flow", "SELECT 'Q1' AS step, 'a' AS name, 5 AS n UNION ALL SELECT 'Q1', 'b', -3", /cannot be less than 0/); await says("Flow", "SELECT 'Q1' AS step, 'a' AS name, 0 AS n UNION ALL SELECT 'Q1', 'b', NULL", /^Q1: 0/);
  const task = (s) => `SELECT 'open' AS name, NULL AS team, '2026-01-01' AS start, NULL AS finish, 0 AS done UNION ALL SELECT 'late', 'x', '2026-01-01 10:00', '2026-01-09', 0.5 UNION ALL SELECT 'someday', 'x', NULL, NULL, NULL${s}`;
  const { f, text } = await draws("Timeline", task("")); assert.match(text, /0 of 3 done, 1 late/); assert.match(text, /No group/); assert.equal(await f.locator("svg rect").count(), 3);
  await says("Timeline", "SELECT 'a' AS name, 'x' AS team, NULL AS start, NULL AS finish, 0 AS done", /0 of 1 done/); await says("Timeline", "SELECT 'a' AS name, 'x' AS team, 'soon' AS start, NULL AS finish, 0 AS done", /"soon" is not a day/);
});
test("applets: Stock without all its numbers, and Board with cards in other stages", async () => {
  await data("data/gaps.sqlite", "CREATE TABLE stock (id INTEGER PRIMARY KEY, name TEXT, unit TEXT, have REAL, low REAL, full REAL); INSERT INTO stock VALUES (1, 'Unknown', NULL, NULL, NULL, NULL), (2, 'Zero', 'kg', 0, 0, 0), (3, 'Milk', 'l', NULL, 2, 10); CREATE TABLE deal (id INTEGER PRIMARY KEY, title TEXT, note TEXT, value REAL, stage TEXT); INSERT INTO deal VALUES (1, 'Ann', '', 5, 'Lead'), (2, 'Bob', '', 5, 'Lost'), (3, 'Cy', '', 5, 'Lost'), (4, 'Di', '', 5, NULL)");
  const f = await show("Gaps", "component: Stock\ndb: data/gaps.sqlite"); await f.getByText("2 to order").waitFor(); assert.doesNotMatch(await f.locator("#root").innerHTML(), /NaN|Infinity|null/); await f.getByText("Milk 10 l").waitFor();
  await f.getByLabel("One more Unknown").click(); await until("counted from nothing", () => rows("data/gaps.sqlite", "SELECT have FROM stock WHERE id = 1")[0].have === 1);
  const b = await show("Stages", "component: Board\ndb: data/gaps.sqlite\nstages: Lead, Won"); await b.getByText("Not shown: 2 in Lost, 1 in no stage").waitFor(); assert.equal(await b.locator("article").count(), 1);
});

/** Count the workers the plugin starts and ends. Each may hold a whole database. */
const workers = () => page.evaluate(() => { if (!window.e2eWorkers) { const W = window.Worker, n = (window.e2eWorkers = { made: 0, on: 0 }); window.Worker = class extends W { constructor(...a) { super(...a); n.made++; n.on++; } terminate() { if (!this.over) { this.over = true; n.on--; } super.terminate(); } }; } return { ...window.e2eWorkers }; });
const people = (file, name) => data(file, `CREATE TABLE contact (id INTEGER PRIMARY KEY, name TEXT, email TEXT, note TEXT); INSERT INTO contact (name) VALUES ('${name}')`);
async function applet(name, access, code) { fs.writeFileSync(at(`applets/${name}.md`), `# Purpose\nx\n# Manifest\n${F}json\n{ "files": { "db": { "type": "sqlite", "access": "${access}" } } }\n${F}\n# Code\n${F}tsx\n${code}\n${F}\n`); await sees(`applets/${name}.md`); }
test("shared: ten blocks read one copy of the database, and all follow every change", async () => {
  await people("data/ten.sqlite", "start"); const table = "component: Table\ndb: data/ten.sqlite\nsql: SELECT name FROM contact"; await show("Ten first", table);
  await people("data/ten2.sqlite", "aaaa"); const ten = table.replace("ten.sqlite", "ten2.sqlite"); await show("Ten allow", ten.replace("SELECT name", "SELECT id, name")); await open("E2E/Ten first.md"); await sleep(300);
  const before = await workers(); await open("E2E/Ten.md", Array(10).fill(block(ten)).join("\n")); await until("ten blocks", async () => (await boxes().count()) === 10);
  const all = async (name) => { for (const box of await marked()) await inside(box).getByText(name, { exact: true }).waitFor(); };
  for (const box of await marked()) if (await box.locator("button.mod-cta").count()) { await box.locator("button.mod-cta").click(); break; }
  await all("aaaa"); assert.ok((await workers()).made - before.made <= 1, `${(await workers()).made - before.made} workers for ten blocks`);
  // Each change leaves the size as it is, and they come at any moment, also while the blocks are reading.
  const size = fs.statSync(at("data/ten2.sqlite")).size;
  for (let round = 0; round < 4; round++) {
    let name; for (let i = 0; i < 8; i++) { name = `r${round}n${i}`; change("data/ten2.sqlite", `UPDATE contact SET name = '${name}'`, i % 2 ? "replace" : "place"); await sleep([0, 5, 40, 110, 1, 160, 90, 0][i]); }
    await all(name);
  }
  assert.equal(fs.statSync(at("data/ten2.sqlite")).size, size);
});
const ENDLESS = "WITH RECURSIVE c(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM c) SELECT count(*) AS n FROM c";
test("shared: a slow query in one block does not hold up the others, and only it fails", async () => {
  await people("data/slow.sqlite", "one");
  await applet("E2ESlow", "read", `import { useState } from "react";\nexport default ({ db }) => { const [s, set] = useState("ready"); return <><p>{s}</p><button onClick={() => { set("running"); db.query("${ENDLESS}").catch((e) => set(e.message)); setTimeout(() => db.query("SELECT name FROM contact").catch((e) => set(e.message)), 100); }}>go</button></>; };`);
  await show("Slow alone", "component: E2ESlow\ndb: data/slow.sqlite"); await show("Slow", "component: Contacts\ndb: data/slow.sqlite", "", `\n${block("component: E2ESlow\ndb: data/slow.sqlite")}`);
  await until("two blocks", async () => (await boxes().count()) === 2); const [people1, slow] = (await marked()).map(inside); await slow.getByText("ready").waitFor(); await named(people1, "one");
  const add = async (name) => { const from = Date.now(); await people1.getByRole("form", { name: "New" }).getByLabel("Name").fill(name); await people1.getByRole("button", { name: "Add" }).click(); await named(people1, name); return Date.now() - from; };
  await slow.getByText("go").click(); await slow.getByText("running").waitFor();
  const first = await add("two"), second = await add("three"); assert.ok(first < 4000 && second < 1500, `${first} ms and ${second} ms while another block's query runs`); assert.equal(await slow.getByText("running").count(), 1, "the slow query still runs");
  await slow.getByText("longer than 10 seconds").waitFor(); await add("four"); assert.equal(rows("data/slow.sqlite", "SELECT count(*) AS n FROM contact")[0].n, 4);
});
test("shared: a slow query ends when its note is left", async () => {
  await workers(); const f = await show("Slow leave", "component: E2ESlow\ndb: data/slow.sqlite"); await f.getByText("ready").waitFor(); await f.getByText("go").click(); await sleep(1600);
  const { on } = await workers(); assert.ok(on >= 1, "it runs"); await open("E2E/Plain.md", "No blocks here.\n"); await until("its worker is gone", async () => (await workers()).on < on, 3000);
});
const POKES = ["PRAGMA query_only = 0", "UPDATE contact SET name = 'bad'", "SELECT 1; PRAGMA query_only = 0", "UPDATE contact SET name = 'bad'", "EXPLAIN PRAGMA query_only = 0", "UPDATE contact SET name = 'bad'", "/* */ PRAGMA query_only = 0", "CREATE TEMP TABLE contact AS SELECT 1 AS id, 'bad' AS name", "WITH a AS (SELECT 1) UPDATE contact SET name = 'bad'", "BEGIN", "ATTACH ':memory:' AS x", "PRAGMA case_sensitive_like = 1"];
test("shared: what an applet does to its copy is not seen by another applet", async () => {
  await people("data/poke.sqlite", "Good"); const file = fs.readFileSync(at("data/poke.sqlite"));
  await applet("E2EPoke", "read", `export default ({ db }) => { const [s, set] = require("react").useState("ready"); return <><p>{s}</p><button onClick={async () => { for (const q of ${JSON.stringify(POKES)}) await db.query(q).catch(() => {}); set("done"); }}>poke</button></>; };`);
  const look = () => draws("Table", "SELECT name FROM contact WHERE name LIKE 'g%'").then((r) => r.text);
  fs.copyFileSync(at("data/poke.sqlite"), at("data/odd.sqlite")); await sleep(300); assert.match(await look(), /Good/);
  const f = await show("Poke", "component: E2EPoke\ndb: data/odd.sqlite"); await f.getByText("poke").click(); await f.getByText("done").waitFor();
  assert.match(await look(), /Good/); assert.deepEqual(fs.readFileSync(at("data/odd.sqlite")), file);
});

/** An applet that says how often it was drawn. Every refresh draws it once. */
const COUNTS = `let drawn = 0;\nexport default ({ db, rows }) => <><p>{rows[0].n}</p><i>{++drawn}</i><button onClick={() => db.run("UPDATE t SET n = n + 1")}>one</button><button onClick={async () => { for (let i = 0; i < 20; i++) await db.run("UPDATE t SET n = n + 1"); }}>twenty</button></>;`;
async function counts(file) {
  await data(file, "CREATE TABLE t (n INTEGER); INSERT INTO t VALUES (0)");
  fs.writeFileSync(at("applets/E2ECount.md"), `# Purpose\nx\n# Manifest\n${F}json\n{ "files": { "db": { "type": "sqlite", "access": "write" } } }\n${F}\n${F}ts\nexport default async ({ db }) => ({ db, rows: await db.query("SELECT n FROM t") });\n${F}\n# Code\n${F}tsx\n${COUNTS}\n${F}\n`); await sees("applets/E2ECount.md");
}
const drawnIn = async (f) => Number(await f.locator("i").innerText());
test("speed: a press shows at once", async () => {
  await counts("data/press.sqlite"); const f = await show("Press", "component: E2ECount\ndb: data/press.sqlite"), took = [];
  for (let i = 1; i <= 8; i++) {
    await sleep(300);
    took.push(await f.locator("#root").evaluate((root, n) => new Promise((yes) => {
      const from = performance.now(), look = new MutationObserver(() => { if (root.querySelector("p")?.textContent === String(n)) { look.disconnect(); yes(performance.now() - from); } });
      look.observe(root, { subtree: true, childList: true, characterData: true }); root.querySelector("button").click();
    }), i));
  }
  // The best of them: a busy computer makes some slow, but a wait in the plugin makes all of them slow.
  assert.ok(Math.min(...took) < 60, `${took.map(Math.round).join(", ")} ms`);
});
test("speed: one change draws each block once, and many in a row do not draw each time", async () => {
  await counts("data/once.sqlite"); const body = "component: E2ECount\ndb: data/once.sqlite"; await show("Once", body); await open("E2E/Twice.md", `${block(body)}\n${block(body)}`); await until("two blocks", async () => (await boxes().count()) === 2);
  const both = (await marked()).map(inside), all = async (n) => { for (const f of both) await f.locator("p").getByText(String(n), { exact: true }).waitFor(); }, drawn = () => Promise.all(both.map(drawnIn));
  await all(0); await sleep(4000); let was = await drawn();
  const since = async () => { await sleep(7000); const now = await drawn(), n = now.map((x, i) => x - was[i]); was = now; return n; };  // long enough for two checks of the file's time
  await both[0].getByText("one", { exact: true }).click(); await all(1); assert.deepEqual(await since(), [1, 1], "after a press in the first block");
  change("data/once.sqlite", "UPDATE t SET n = 50"); await all(50); assert.deepEqual(await since(), [1, 1], "after a change by another program");
  await both[0].getByText("twenty").click(); await all(70); const [own] = await since(); assert.ok(own <= 8, `${own} times for 20 changes in a row`);
});
/** Follow the height of the first block each time its page loads: how long until it is set, and the lowest it was. */
const heights = () => page.evaluate(() => new Promise((yes) => {
  const box = [...document.querySelectorAll(".workspace-leaf.mod-active iframe.fenced-applet-frame")].find((b) => b.offsetHeight), place = box.parentElement, was = box.offsetHeight; let from = 0, set = 0, low = was;
  const look = new MutationObserver(() => { const now = parseInt(box.style.height); if (now === 999) return; set ||= performance.now() - from; low = Math.min(low, now); }); look.observe(box, { attributes: true, attributeFilter: ["style"] });
  box.addEventListener("load", () => { from = performance.now(); box.style.height = "999px"; /* to see it set again, also to the same height */ setTimeout(() => { look.disconnect(); yes({ was, set, low }); }, 800); }, { once: true });
  box.remove(); place.append(box);  // as Obsidian does when it is scrolled away and back
}));
test("speed: a block opens without a wait, and does not shrink when it comes back", async () => {
  await counts("data/open.sqlite"); await show("Open", "component: E2ECount\ndb: data/open.sqlite"); await fits();
  const took = []; for (let i = 0; i < 6; i++) { const h = await heights(); took.push(h.set || Infinity); assert.equal(h.low, h.was, "it keeps its height"); }
  assert.ok(Math.min(...took) < 45, `${took.map(Math.round).join(", ")} ms after its page loaded`);
  // This one draws first and asks for its rows after that.
  await applet("E2ELate", "read", `import { useEffect, useState } from "react";\nexport default ({ db }) => { const [rows, set] = useState(null); useEffect(() => { db.query("WITH RECURSIVE c(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM c LIMIT 20) SELECT i FROM c").then(set); }, []); return rows ? rows.map((r) => <p key={r.i}>row {r.i}</p>) : <p>Loading</p>; };`);
  const f = await show("Late", "component: E2ELate\ndb: data/open.sqlite"); await f.getByText("row 20", { exact: true }).waitFor(); await fits();
  for (let i = 0; i < 4; i++) { const h = await heights(); assert.ok(h.was > 200 && h.low === h.was, `from ${h.was} px to ${h.low} px`); }
});

test("speed: a press after a rest is quick too", async () => {
  await counts("data/rest.sqlite"); const f = await show("Rest", "component: E2ECount\ndb: data/rest.sqlite"), took = [];
  for (let i = 1; i <= 3; i++) {
    await sleep(32000);  // SQLite is stopped after 30 seconds
    took.push(await f.locator("#root").evaluate((root, n) => new Promise((yes) => {
      const from = performance.now(), look = new MutationObserver(() => { if (root.querySelector("p")?.textContent === String(n)) { look.disconnect(); yes(performance.now() - from); } });
      look.observe(root, { subtree: true, childList: true, characterData: true }); root.querySelector("button").click();
    }), i));
  }
  assert.ok(Math.min(...took) < 40, `${took.map(Math.round).join(", ")} ms`);
});
test("redraws: a change that is not about a block leaves it alone", async () => {
  const edit = (note, from, to) => page.evaluate(([n, a, b]) => window.app.vault.process(window.app.vault.getFileByPath(n), (t) => t.replace(a, b)), [note, from, to]), same = (f) => f.locator("body").evaluate((b) => b.dataset.same === "yes");
  await counts("data/alone.sqlite"); let f = await show("Alone", "component: E2ECount\ndb: data/alone.sqlite"); await f.locator("body").evaluate((b) => { b.dataset.same = "yes"; });
  await edit("applets/E2ECount.md", "# Purpose\n", "# Purpose\nOther words.\n"); await sleep(1500); assert.ok(await same(f), "new words around the code do not start it anew");
  await f.getByText("one", { exact: true }).click(); await f.locator("p").getByText("1", { exact: true }).waitFor(); change("data/alone.sqlite", "UPDATE t SET n = 70"); await f.locator("p").getByText("70", { exact: true }).waitFor(); assert.ok(await same(f), "and it still follows its file");
  await edit("applets/E2ECount.md", ">one<", ">another<"); await boxes().first().locator("button.mod-cta").waitFor(); f = await allow(); await f.getByText("another", { exact: true }).waitFor();
  // Blocks with an error
  fs.writeFileSync(at("E2E/Unrelated.md"), "x"); await sees("E2E/Unrelated.md"); await open("E2E/Broken.md", `${block("component: E2ENowhere")}\n${block("component: E2ECount\ndb: data/not-yet.sqlite")}`);
  await boxes().nth(1).locator("button.mod-cta").click(); await boxes().nth(1).getByText("No such file").waitFor();
  await page.evaluate(() => { window.said = 0; for (const b of document.querySelectorAll(".workspace-leaf.mod-active .block-language-applet")) new MutationObserver(() => window.said++).observe(b, { childList: true }); });
  for (let i = 0; i < 3; i++) { await edit("E2E/Unrelated.md", "x", `x${i}`); await sleep(500); } assert.equal(await page.evaluate(() => window.said), 0, "an edit elsewhere does not try them again");
  change("data/not-yet.sqlite", "CREATE TABLE t (n INTEGER); INSERT INTO t VALUES (5)"); await inside(boxes().nth(1)).locator("p").getByText("5", { exact: true }).waitFor();
  fs.writeFileSync(at("E2E/Unrelated.md"), `# Manifest\n${F}json\n{}\n${F}\n# Code\n${F}tsx\nexport default () => <i>found</i>;\n${F}\n`); fs.renameSync(at("E2E/Unrelated.md"), at("E2E/E2ENowhere.md")); await (await allow(boxes().first())).getByText("found").waitFor();
});
/** What a sync program does to a file: the whole file arrives, with the time it was changed on the other computer. */
function arrive(file, n, ago, how = "replace") { change(file, `UPDATE t SET n = ${n}`, how); const t = Date.now() / 1000 - ago; fs.utimesSync(at(file), t, t); }
test("sync: a file that comes from another computer is followed, whatever its time says", async () => {
  await counts("data/sync.sqlite"); const f = await show("Sync", "component: E2ECount\ndb: data/sync.sqlite"), is = (n) => f.locator("p").getByText(String(n), { exact: true }).waitFor();
  arrive("data/sync.sqlite", 11, 3600); await is(11); arrive("data/sync.sqlite", 12, 7200, "place"); await is(12);  // older than what was there
  arrive("data/sync.sqlite", 13, -600); await is(13); arrive("data/sync.sqlite", 14, -600); await is(14);  // the other clock is ahead
  await f.getByText("one", { exact: true }).click(); await is(15); assert.equal(rows("data/sync.sqlite", "SELECT n FROM t")[0].n, 15);  // a press starts from what came
  // It is away for a while, and then half of it is there
  const whole = fs.readFileSync(at("data/sync.sqlite")); fs.rmSync(at("data/sync.sqlite")); await sleep(5000); await is(15); assert.equal(await boxes().first().locator(".fenced-applet-error").count(), 0, "it keeps what it shows");
  fs.writeFileSync(at("data/sync.sqlite"), whole.subarray(0, 5000)); await sleep(2500); fs.writeFileSync(at("data/sync.sqlite"), whole); await is(15); arrive("data/sync.sqlite", 16, 60); await is(16);
  // Many versions, one after another, while someone presses
  for (let i = 0; i < 25; i++) { arrive("data/sync.sqlite", 100 + i, 1000 - i); if (i % 5 === 2) await f.getByText("one", { exact: true }).click(); await sleep(60 + (i * 37) % 150); }
  await sleep(1500); await is(rows("data/sync.sqlite", "SELECT n FROM t")[0].n); assert.equal(await boxes().first().locator(".fenced-applet-error").count(), 0);
  arrive("data/sync.sqlite", 500, 9000); await is(500); await f.getByText("one", { exact: true }).click(); await is(501); assert.equal(rows("data/sync.sqlite", "PRAGMA integrity_check")[0].integrity_check, "ok");
});
test("sync: a note that comes from another computer is followed", async () => {
  fs.writeFileSync(at("E2E/Synced.md"), "---\nn: 1\n---\nfirst"); await sees("E2E/Synced.md");
  fs.writeFileSync(at("applets/E2ENote.md"), `# Manifest\n${F}json\n{ "files": { "note": { "type": "md", "access": "write" } } }\n${F}\n# Code\n${F}tsx\nexport default ({ note }) => <><p>{note.properties.n}</p><button onClick={() => note.set({ n: note.properties.n + 1 })}>one</button></>;\n${F}\n`); await sees("applets/E2ENote.md");
  const f = await show("SyncNote", "component: E2ENote\nnote: E2E/Synced.md"), is = (n) => f.locator("p").getByText(String(n), { exact: true }).waitFor(); await is(1);
  for (const [n, ago] of [[2, 3600], [3, 7200], [4, -600], [5, 60]]) { fs.writeFileSync(at("E2E/Synced.md.tmp"), `---\nn: ${n}\n---\nfirst`); fs.renameSync(at("E2E/Synced.md.tmp"), at("E2E/Synced.md")); const t = Date.now() / 1000 - ago; fs.utimesSync(at("E2E/Synced.md"), t, t); await is(n); }
  await f.getByText("one", { exact: true }).click(); await is(6); assert.match(fs.readFileSync(at("E2E/Synced.md"), "utf8"), /n: 6\n---\nfirst/);
});

fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(user, { recursive: true }); fs.cpSync(path.join(here, "example/vault"), vault, { recursive: true });
fs.writeFileSync(path.join(user, "obsidian.json"), JSON.stringify({ vaults: { e2e0000000000001: { path: vault, ts: Date.now(), open: true } }, updateDisabled: true }));
const results = []; let failed = 0;
process.on("exit", () => { if (!flags.includes("--keep")) app?.kill(); });
await start(); version = await page.title().then((t) => /Obsidian (\S+)$/.exec(t)?.[1] ?? "");
await page.getByText("Trust author and enable plugins").click(); await until("the plugin starts", () => page.evaluate(() => !!window.app.plugins.plugins["fenced-applets"])); await page.keyboard.press("Escape"); await page.evaluate(() => window.app.setting.close());
console.log(`Obsidian ${version}`);
for (const { name, run } of tests) {
  if (words.length && !words.some((w) => name.includes(w))) continue;
  const from = Date.now(), slug = name.replace(/[^a-z]+/gi, "-").slice(0, 40); let error = "";
  try { await run(); assert.deepEqual(problems.splice(0), []); } catch (e) { error = e.message; failed++; }
  await page.screenshot({ path: path.join(out, `${slug}.png`) }).catch(() => {});
  results.push({ name, ok: !error, ms: Date.now() - from, error, picture: `${slug}.png` }); console.log(`${error ? "FAIL" : "ok  "} ${name} (${((Date.now() - from) / 1000).toFixed(1)} s)${error ? `\n     ${error.split("\n").slice(0, 6).join("\n     ")}` : ""}`);
}
fs.writeFileSync(path.join(out, "report.json"), JSON.stringify({ at: new Date().toISOString(), obsidian: version, platform: process.platform, passed: results.length - failed, failed, results }, null, 2));
fs.writeFileSync(path.join(out, "report.md"), `# E2E\n${new Date().toISOString()}, Obsidian ${version}, ${process.platform}. ${results.length - failed} passed, ${failed} failed.\n\n${results.map((r) => `## ${r.ok ? "Passed" : "FAILED"}: ${r.name}\n${r.error ? `${F}\n${r.error}\n${F}\n` : ""}![](${r.picture})\n`).join("\n")}`);
console.log(`${results.length - failed} passed, ${failed} failed. ${path.relative(process.cwd(), path.join(out, "report.md"))}`);
if (!flags.includes("--keep")) await stop();
process.exit(failed ? 1 : 0);
