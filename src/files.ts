// Reads and writes the vault. Only requests that passed judge() in note.ts arrive here.
import { parseYaml, type App, type TFile } from "obsidian";
import wasm from "sql.js/dist/sql-wasm-browser.wasm";
import workerCode from "../build/sql.worker.txt";
import type { Answer, Job, Rows, SqlValue } from "./sql.worker.ts";
import { cleanPath, type FileRule } from "./note.ts";

const LONGEST_MS = 10_000, SLOW_MS = 1000, IDLE_MS = 30_000, SPARE_MS = 500, COPIES = 5, COPY_EVERY_MS = 60 * 60_000;
const CLOSED = "The applet was closed";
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

function startWorker() {
  const url = URL.createObjectURL(new Blob([workerCode], { type: "text/javascript" })), worker = new Worker(url);
  URL.revokeObjectURL(url);
  worker.postMessage({ wasm });
  return worker;
}
/** SQLite takes a while to start after a rest, and a press needs it twice: to write, and to read again. So while an applet that writes is on screen, two are kept ready.
 *  They hold no database and have run nothing: what one applet did in a worker never reaches another. */
class Spares {
  private ready: Worker[] = [];
  private timer = 0;
  private users = 0;
  private off = false;
  take() { const worker = this.ready.pop() ?? startWorker(); worker.onerror = null; this.later(); return worker; }
  private later() {
    window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => {  // not at once: something is waiting for the worker that was just taken
      if (this.off) return;
      if (!this.users) return this.clear();
      while (this.ready.length < 2) {
        const worker = startWorker();
        worker.onerror = () => { this.ready = this.ready.filter((w) => w !== worker); };
        this.ready.push(worker);
      }
    }, SPARE_MS);
  }
  private clear() { for (const worker of this.ready.splice(0)) worker.terminate(); }
  use(by: 1 | -1) { this.users += by; if (!this.users) this.later(); }
  stop() { this.off = true; this.clear(); }
}
const spares = new Spares();

/** A worker that starts at its first job, does one job at a time, and stops when it has had none for a while: it may hold a whole database. */
export class Sql {
  private worker: Worker | null = null;
  private last: Promise<unknown> = Promise.resolve();
  private fail: ((e: Error) => void) | null = null;
  private idle = 0;
  closed = false;
  get running() { return !!this.worker; }

  do(job: Job): Promise<Answer> {
    const next = this.last.then(() => { window.clearTimeout(this.idle); return this.send(job); }).finally(() => {
      window.clearTimeout(this.idle);
      if (this.worker) this.idle = window.setTimeout(() => this.stop(), IDLE_MS);
    });
    this.last = next.catch(() => {});
    return next;
  }
  private send(job: Job) {
    return new Promise<Answer>((yes, no) => {
      if (this.closed) throw new Error(CLOSED);
      const worker = (this.worker ??= spares.take());
      const timer = window.setTimeout(() => this.stop(`SQL stopped: it took longer than ${LONGEST_MS / 1000} seconds`), LONGEST_MS);
      this.fail = (e) => { window.clearTimeout(timer); this.fail = null; no(e); };
      worker.onmessage = ({ data }: MessageEvent<Answer>) => {
        if (data.error !== undefined) return this.fail?.(new Error(data.error));
        window.clearTimeout(timer); this.fail = null; yes(data);
      };
      worker.onerror = (e) => this.stop(e.message || "SQLite could not start");
      worker.postMessage(job, "load" in job ? [job.load.buffer as ArrayBuffer] : []);  // hand it over: a copy of a large database takes time and memory
    });
  }
  stop(why = CLOSED) { this.worker?.terminate(); this.worker = null; this.fail?.(new Error(why)); }
  close() { this.closed = true; window.clearTimeout(this.idle); this.stop(); }
}
/** The worker of one applet on screen: for what it writes, and for what it reads once a query of its was slow. */
export class OwnSql extends Sql {
  slow = false;
  constructor(private writes: boolean) { super(); if (writes) spares.use(1); }
  private taken: Sql | null = null;
  /** Take over the worker that runs a slow query, until that is done. */
  take(sql: Sql, done: Promise<unknown>) {
    this.slow = true;
    if (this.closed) return sql.close();
    this.taken = sql;
    void done.finally(() => { sql.close(); this.taken = null; });
  }
  close() { if (this.writes && !this.closed) spares.use(-1); super.close(); this.taken?.close(); }
}

/** A `-wal` or `-journal` file beside the database means another program has it open, or left changes that are not in it yet. */
export async function openElsewhere(app: App, path: string) {
  for (const end of ["-wal", "-journal"]) if ((await app.vault.adapter.stat(path + end))?.size) return end;
  return null;
}
async function refuseIfOpen(app: App, file: TFile) {
  const end = await openElsewhere(app, file.path);
  if (end) throw new Error(`${file.path} is open in another program (${end} file). Close it there first`);
}
async function readDatabase(app: App, file: TFile) {
  await refuseIfOpen(app, file);
  return new Uint8Array(await app.vault.readBinary(file));
}
const buffer = (bytes: Uint8Array) => bytes.slice().buffer;

/** One database, open for reading once for all the blocks that show it. */
class Reader {
  private sql = new Sql();
  private holds = "";
  private last: Promise<unknown> = Promise.resolve();
  constructor(private app: App, private path: string) {}

  async query(own: OwnSql, sql: string, args: SqlValue[]): Promise<Rows> {
    const turn = this.last.then(() => this.turn(own, sql, args));
    this.last = turn.catch(() => {});
    return (await (await turn).answer).rows!;
  }
  /** Ends when the next query may start. The answer is in an object, because a slow one comes later than that. */
  private async turn(own: OwnSql, sql: string, args: SqlValue[]): Promise<{ answer: Promise<Answer> }> {
    if (own.closed) throw new Error(CLOSED);
    const { app } = this, file = need(app, this.path);
    if (own.slow) return { answer: readDatabase(app, file).then((bytes) => own.do({ bytes, sql, args, write: false })) };
    await this.load(file);
    const worker = this.sql, answer = worker.do({ sql, args, write: false }), kept = answer.then((a) => a.kept, () => false);
    let timer = 0;
    const slow = new Promise<"slow">((yes) => { timer = window.setTimeout(() => yes("slow"), SLOW_MS); }), end = await Promise.race([kept, slow]);
    window.clearTimeout(timer);
    if (end !== true) this.holds = "";
    if (end === "slow") { this.sql = new Sql(); own.take(worker, kept); }  // do not let the other blocks wait for it
    return { answer };
  }
  /** Read the file, unless it is the one that is open already. */
  private async load(file: TFile) {
    const { adapter } = this.app.vault, at = await adapter.stat(file.path), stamp = `${file.path}|${at?.ctime}|${at?.mtime}|${at?.size}`;
    if (this.sql.running && this.holds === stamp) return refuseIfOpen(this.app, file);
    this.holds = "";
    const now = Date.now(), load = await readDatabase(this.app, file);
    await this.sql.do({ load });
    // A second change within one tick of the file's clock would leave the same time. Some disks count in whole seconds.
    const tick = at && at.mtime % 1000 ? 50 : 2000;
    if (at && now - at.mtime > tick) this.holds = stamp;
  }
  stop() { this.sql.close(); }
}
export class Readers {
  private all = new Map<string, Reader>();
  constructor(private app: App) {}
  query(own: OwnSql, path: string, sql: string, args: SqlValue[]) {
    let reader = this.all.get(path);
    if (!reader) this.all.set(path, (reader = new Reader(this.app, path)));
    return reader.query(own, sql, args);
  }
  stop() { for (const reader of this.all.values()) reader.stop(); spares.stop(); }
}

let writing: Promise<unknown> = Promise.resolve();
/** Writes go one at a time across all applets, and each starts from the file as it is now. */
function inLine<T>(job: () => Promise<T>) {
  const next = writing.then(job);
  writing = next.catch(() => {});
  return next;
}

export const run = (app: App, sql: Sql, copies: Copies, path: string, text: string, args: SqlValue[]) => inLine(async () => {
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
