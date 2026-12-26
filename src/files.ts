// Reads and writes the vault. Only requests that passed judge() in note.ts arrive here.
import { parseYaml, type App, type TFile } from "obsidian";
import wasm from "sql.js/dist/sql-wasm-browser.wasm";
import workerCode from "../build/sql.worker.txt";
import type { Answer, Job } from "./sql.worker.ts";
import { cleanPath, type FileRule } from "./note.ts";

const LONGEST_MS = 10_000, COPIES = 5, COPY_EVERY_MS = 60 * 60_000;
const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/;

/** Looked up by name, never by listing the vault. macOS may store a name decomposed (NFD). */
export const find = ({ vault }: App, path: string): TFile | null => vault.getFileByPath(path) ?? vault.getFileByPath(path.normalize("NFD"));
function need(app: App, path: string) {
  const file = find(app, path);
  if (!file) throw new Error(`No such file: ${path}`);
  return file;
}

/** Make a file, and the folders it is in. */
async function make({ vault }: App, path: string, bytes: ArrayBuffer) {
  const folder = path.split("/").slice(0, -1).join("/");
  if (folder && !(await vault.adapter.exists(folder))) await vault.createFolder(folder);
  await vault.createBinary(path, bytes);
}

/** One worker for each applet on screen, one job at a time. */
export class Sql {
  private worker: Worker | null = null;
  private last: Promise<unknown> = Promise.resolve();
  private fail: ((e: Error) => void) | null = null;

  do(job: Job): Promise<Answer> {
    const next = this.last.then(() => this.send(job));
    this.last = next.catch(() => {});
    return next;
  }
  private start() {
    const url = URL.createObjectURL(new Blob([workerCode], { type: "text/javascript" })), worker = new Worker(url);
    URL.revokeObjectURL(url);
    worker.postMessage({ wasm });
    return worker;
  }
  private send(job: Job) {
    return new Promise<Answer>((yes, no) => {
      const worker = (this.worker ??= this.start());
      const timer = window.setTimeout(() => this.stop(`SQL stopped: it took longer than ${LONGEST_MS / 1000} seconds`), LONGEST_MS);
      this.fail = (e) => { window.clearTimeout(timer); this.fail = null; no(e); };
      worker.onmessage = ({ data }: MessageEvent<Answer>) => {
        if (data.error !== undefined) return this.fail?.(new Error(data.error));
        window.clearTimeout(timer); this.fail = null; yes(data);
      };
      worker.onerror = (e) => this.stop(e.message || "SQLite could not start");
      worker.postMessage(job);
    });
  }
  stop(why = "The applet was closed") { this.worker?.terminate(); this.worker = null; this.fail?.(new Error(why)); }
}

/** A `-wal` or `-journal` file beside the database means another program has it open, or left changes that are not in it yet. */
export async function openElsewhere(app: App, path: string) {
  for (const end of ["-wal", "-journal"]) if ((await app.vault.adapter.stat(path + end))?.size) return end;
  return null;
}
async function readDatabase(app: App, file: TFile) {
  const end = await openElsewhere(app, file.path);
  if (end) throw new Error(`${file.path} is open in another program (${end} file). Close it there first`);
  return new Uint8Array(await app.vault.readBinary(file));
}
const buffer = (bytes: Uint8Array) => bytes.slice().buffer;

export const query = async (app: App, sql: Sql, path: string, text: string, args: Job["args"]) =>
  (await sql.do({ bytes: await readDatabase(app, need(app, path)), sql: text, args, write: false })).rows;

let writing: Promise<unknown> = Promise.resolve();
/** Writes go one at a time across all applets, and each starts from the file as it is now. */
function inLine<T>(job: () => Promise<T>) {
  const next = writing.then(job);
  writing = next.catch(() => {});
  return next;
}

export const run = (app: App, sql: Sql, copies: Copies, path: string, text: string, args: Job["args"]) => inLine(async () => {
  const file = need(app, path), before = await app.vault.adapter.stat(file.path), old = await readDatabase(app, file);
  const { bytes } = await sql.do({ bytes: old, sql: text, args, write: true });
  await copies.keep(path, old);
  const now = await app.vault.adapter.stat(file.path);
  if (now?.mtime !== before?.mtime || now?.size !== before?.size) throw new Error(`${path} was changed by something else just now. Nothing was saved. Try again`);
  await app.vault.modifyBinary(file, buffer(bytes!));
});

/** Make a missing database, if the manifest says how. In line with the writes: two blocks may want to make the same one. */
export const prepareFile = (app: App, sql: Sql, path: string, rule: FileRule) => find(app, path) ? Promise.resolve() : inLine(async () => {
  if (find(app, path)) return;
  if (!rule.create) throw new Error(`No such file: ${path}`);
  if (!/\.(sqlite3?|db)$/i.test(path)) throw new Error(`${path}: a new database must end in .sqlite, .sqlite3 or .db`);
  const { bytes } = await sql.do({ sql: rule.create, args: [], write: true });
  await make(app, path, buffer(bytes!));
});

const split = (note: string) => { const top = FRONTMATTER.exec(note)?.[0] ?? ""; return { top, body: note.slice(top.length) }; };
export async function readMarkdown(app: App, path: string) {
  const note = await app.vault.cachedRead(need(app, path));
  const properties = parseYaml(FRONTMATTER.exec(note)?.[1] ?? "") as Record<string, unknown> | null;
  return { text: split(note).body, properties: properties ?? {} };
}
/** Replace the body and keep the properties. `seen` is the body the applet was looking at: if it is not that any more, nothing is written. */
export const writeMarkdown = (app: App, path: string, text: string, seen: string) => app.vault.process(need(app, path), (note) => {
  const { top, body } = split(note);
  if (body !== seen) throw new Error(`${path} was changed by something else. Nothing was saved. Try again`);
  return top + text;
}).then(() => {});
export const setProperties = (app: App, path: string, props: Record<string, unknown>) =>
  app.fileManager.processFrontMatter(need(app, path), (now: Record<string, unknown>) => { for (const [k, v] of Object.entries(props)) if (v === null) delete now[k]; else now[k] = v; });

export type Copy = { path: string; at: string; file: string };
/** Copies of a database from before an applet changed it: the first change in each hour, the last five. Notes have Obsidian's File recovery. */
export class Copies {
  constructor(private app: App, private root: string, private onChange: (all: Copy[]) => void) {}
  async changed() { this.onChange(await this.list()); }
  async list(path?: string): Promise<Copy[]> {
    const { adapter } = this.app.vault, found: string[] = [];
    const walk = async (dir: string) => { if (!(await adapter.exists(dir))) return; const { files, folders } = await adapter.list(dir); found.push(...files); for (const f of folders) await walk(f); };
    await walk(path ? `${this.root}/${path}` : this.root);
    return found.map((file) => { const parts = file.slice(this.root.length + 1).split("/"); return { file, at: parts.pop()!, path: parts.join("/").normalize("NFC") }; }).sort((a, b) => b.at.localeCompare(a.at));
  }
  async keep(path: string, bytes: Uint8Array, always = false) {
    const { adapter } = this.app.vault, old = await this.list(path), last = old[0] && (await adapter.stat(old[0].file))?.mtime;
    if (!always && last && Date.now() - last < COPY_EVERY_MS) return;
    await adapter.mkdir(`${this.root}/${path}`);
    await adapter.writeBinary(`${this.root}/${path}/${new Date().toISOString().replace(/:/g, "-")}`, buffer(bytes));
    for (const extra of old.slice(COPIES - 1)) await adapter.remove(extra.file);
    await this.changed();
  }
  /** Put a copy back. What is there now is copied first, so this can be undone as well. */
  restore = ({ path, file: copy }: Copy) => inLine(async () => {
    const { vault } = this.app, bytes = await vault.adapter.readBinary(copy), file = find(this.app, path);
    if (!file) return make(this.app, cleanPath(path), bytes);
    await this.keep(path, await readDatabase(this.app, file), true);
    await vault.modifyBinary(file, bytes);
  });
}
