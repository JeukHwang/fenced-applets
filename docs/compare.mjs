// The picture at the top of the README: one note in the real Obsidian, in source mode and in reading view, side by side. `npm run compare`
// OBSIDIAN is the path of the app if it is not in the usual place. Your own Obsidian and vaults are not touched.
import { spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import initSqlJs from "sql.js";

const here = fileURLToPath(new URL("../", import.meta.url)), out = path.join(here, "test/out/compare"), vault = path.join(out, "vault"), user = path.join(out, "user");
const APP = process.env.OBSIDIAN ?? (process.platform === "darwin" ? "/Applications/Obsidian.app/Contents/MacOS/Obsidian" : "/opt/Obsidian/obsidian");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(what, get) { let last; for (const end = Date.now() + 60000; Date.now() < end; await sleep(100)) { try { const got = await get(); if (got) return got; } catch (e) { last = e; } } throw new Error(`Waited 60 s: ${what} (${last?.message})`); }
const port = await new Promise((yes) => { const s = net.createServer().listen(0, "127.0.0.1", () => { const { port } = s.address(); s.close(() => yes(port)); }); });

// A vault with the plugin, one component, one database and one note
fs.rmSync(out, { recursive: true, force: true });
for (const d of ["applets", "data"]) fs.mkdirSync(path.join(vault, d), { recursive: true });
fs.mkdirSync(user, { recursive: true });
fs.cpSync(path.join(here, "example/vault/.obsidian"), path.join(vault, ".obsidian"), { recursive: true });
fs.writeFileSync(path.join(vault, ".obsidian/app.json"), JSON.stringify({ showUnsupportedFiles: true }));  // so that the list shows the database too
fs.copyFileSync(path.join(here, "example/vault/applets/Contacts.md"), path.join(vault, "applets/Contacts.md"));
const S = await initSqlJs(), demo = new S.Database(fs.readFileSync(path.join(here, "example/vault/data/demo.sqlite"))), db = new S.Database();
db.exec("CREATE TABLE contact (id INTEGER PRIMARY KEY, name TEXT, email TEXT, note TEXT)");
for (const row of demo.exec("SELECT id, name, email, note FROM contact")[0].values) db.run("INSERT INTO contact VALUES (?, ?, ?, ?)", row);
fs.writeFileSync(path.join(vault, "data/contacts.sqlite"), db.export());
fs.writeFileSync(path.join(vault, "People to call.md"), "```applet\ncomponent: Contacts\ndb: data/contacts.sqlite\n```\n");
fs.writeFileSync(path.join(user, "obsidian.json"), JSON.stringify({ vaults: { e2e0000000000002: { path: vault, ts: Date.now(), open: true } }, updateDisabled: true }));

const app = spawn(APP, [`--remote-debugging-port=${port}`, `--user-data-dir=${user}`, "--force-device-scale-factor=2", ...(process.platform === "linux" ? ["--no-sandbox"] : [])], { stdio: "ignore" });
process.on("exit", () => app.kill());
const obsidian = await until("Obsidian starts", () => chromium.connectOverCDP(`http://127.0.0.1:${port}`));
const page = await until("the vault opens", async () => { const p = obsidian.contexts()[0].pages().find((x) => x.url().startsWith("app://obsidian.md")); return (await p.evaluate(() => !!window.app?.workspace?.layoutReady)) && p; });
await page.getByText("Trust author and enable plugins").click();
await until("the plugin starts", () => page.evaluate(() => !!window.app.plugins.plugins["fenced-applets"]));
await page.keyboard.press("Escape"); await page.evaluate(() => window.app.setting.close());
await page.setViewportSize({ width: 900, height: 480 }); await page.evaluate(() => window.app.workspace.leftSplit.setSize(205));
const show = (state) => page.evaluate(async (s) => { const { workspace, vault } = window.app; await workspace.getLeaf(false).openFile(vault.getFileByPath("People to call.md"), { state: s }); }, state);
for (const folder of ["applets", "data"]) await page.locator(".nav-folder-title", { hasText: folder }).click();
await show({ mode: "source", source: true }); await page.locator(".cm-line", { hasText: "component: Contacts" }).waitFor(); await page.mouse.move(5, 475); await sleep(700);
await page.screenshot({ path: path.join(out, "source.png") });

await show({ mode: "preview" });
const block = page.locator(".markdown-preview-view .block-language-applet"); await block.getByText("Allow", { exact: true }).click();
const inside = block.locator("iframe").contentFrame().locator("iframe").contentFrame();
await inside.getByLabel("Change Ben Okafor").click(); await inside.getByRole("button", { name: "Save" }).waitFor(); await page.mouse.move(5, 475); await sleep(700);
await page.screenshot({ path: path.join(out, "reading.png") });
// The page around the two pictures is drawn in the same window, so no other browser is needed.
await page.setViewportSize({ width: 1400, height: 900 });
const picture = (id) => `src="data:image/png;base64,${fs.readFileSync(path.join(out, `${id}.png`), "base64")}"`;
await page.setContent(fs.readFileSync(new URL("compare.html", import.meta.url), "utf8").replace(/id="(source|reading)"/g, (_, id) => picture(id)));
await page.evaluate(() => Promise.all([...document.images].map((i) => i.decode()))); await sleep(300);
await page.locator("main").screenshot({ path: path.join(here, "docs/gallery/compare.png") });
console.log("docs/gallery/compare.png");
process.exit(0);
