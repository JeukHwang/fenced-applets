// One `applet` block on screen: ask, open the sandbox, and answer its requests.
import { MarkdownRenderChild, parseYaml } from "obsidian";
import { keyOf } from "./approvals.ts";
import { compile, nameOf, type Component } from "./compile.ts";
import { find, openElsewhere, OwnSql, prepareFile, readMarkdown, run, setProperties, writeMarkdown } from "./files.ts";
import type { Look, NoteFile, Start, ToFrame, ToHost } from "./frame.tsx";
import type FencedApplets from "./main.ts";
import { bind, judge } from "./note.ts";
import { sandbox, variablesIn } from "./sandbox.ts";

type Bound = { component: Component; paths: Record<string, string>; options: Record<string, unknown>; key: string };
const MOST_WAITING = 200, TALLEST = 20_000, CHECK_MS = 3000, PAUSE_MS = 100;

function later(ms: number, job: () => unknown) {
  let timer = 0;
  return Object.assign(() => { window.clearTimeout(timer); timer = window.setTimeout(job, ms); }, { stop: () => window.clearTimeout(timer) });
}

export class AppletView extends MarkdownRenderChild {
  private turn = 0;
  private close = () => {};
  private failed = false;
  /** Look again at whether to update, after the settings changed. */
  recheck = () => {};
  /** What this block would run, whether it is running or still asking. */
  key = "";
  private used = new Set<string>();
  /** Names of the files this block needs, found or not. */
  private sought = new Set<string>();
  /** What is on screen: the code, the files and the options. */
  private running = "";
  constructor(el: HTMLElement, private plugin: FencedApplets, private text: string) { super(el); }

  onload() {
    const redraw = later(200, () => this.codeChanged());
    // After an error, the fix may be a corrected note, or the missing file, wherever it is put.
    const seen = (path: string) => { if (this.used.has(path.normalize("NFC")) || (this.failed && this.sought.has(nameOf(path)))) redraw(); };
    const { vault } = this.app;
    this.registerEvent(vault.on("modify", (f) => seen(f.path)));
    this.registerEvent(vault.on("create", (f) => seen(f.path)));
    this.registerEvent(vault.on("rename", (f, old) => { seen(f.path); seen(old); }));
    this.register(redraw.stop);
    this.plugin.views.add(this);
    void this.draw();
  }
  onunload() { this.plugin.views.delete(this); this.turn = -1; this.close(); }
  private get app() { return this.plugin.app; }
  private clear() { this.close(); this.close = this.recheck = () => {}; this.running = ""; this.containerEl.empty(); }
  private say(text: string) { this.clear(); this.failed = true; this.containerEl.createEl("p", { text, cls: "fenced-applet-error" }); }

  private async bound(used: Set<string>, sought: Set<string>): Promise<Bound> {
    const { component: named, ...given } = (parseYaml(this.text) ?? {}) as Record<string, unknown>;
    const name = typeof named === "number" ? String(named) : named;
    if (typeof name !== "string" || !name) throw new Error("Write component: and the name of a note");
    const component = await compile(this.app, name, used, sought), { paths, options } = bind(component.manifest, given);
    for (const path of Object.values(paths)) sought.add(nameOf(path));
    return { component, paths, options, key: await keyOf(component, paths, options) };
  }
  /** A note of this applet was changed. If only words around the code were, what is on screen goes on: starting anew would lose what was typed in it. */
  private async codeChanged() {
    const { running } = this;
    if (running) try { if (JSON.stringify(await this.bound(new Set(), new Set())) === running && this.running === running) return; } catch { /* draw() says what is wrong */ }
    if (this.turn !== -1) void this.draw();
  }

  async draw() {
    const mine = ++this.turn, { approvals } = this.plugin;
    this.running = "";
    try {
      const bound = await this.bound((this.used = new Set()), (this.sought = new Set()));
      if (mine !== this.turn) return;
      this.failed = false;
      this.key = bound.key;
      if (!approvals.has(bound.key)) this.ask(bound);
      else if (approvals.froze(bound.key)) this.askAgain(bound);
      else await this.show(bound, mine);
    } catch (e) { if (mine === this.turn) this.say((e as Error).message); }
  }

  private ask({ component: c, paths, options, key }: Bound) {
    this.clear();
    const el = this.containerEl, files = Object.entries(paths).map(([name, path]) => ({ path, access: c.manifest.files[name].access, missing: !find(this.app, path) })), writes = files.some((f) => f.access === "write");
    el.createEl("p").createEl("strong", { text: files.length ? `Allow ${c.path} to use:` : `Allow ${c.path}? It uses no files.` });
    const list = el.createEl("ul");
    for (const f of files) list.createEl("li", { text: `${f.path}: ${f.access === "write" ? "read and change" : "read only"}${f.missing ? " (will be created)" : ""}` });
    if (writes && Object.keys(options).length) el.createEl("p").createEl("small", { text: `Options: ${JSON.stringify(options)}` });
    el.createEl("p").createEl("small", { text: `No other files and no internet. Code: ${Object.keys(c.modules).filter((m) => !m.endsWith("#manifest")).join(", ")}` });
    el.createEl("button", { text: "Allow", cls: "mod-cta" }).onclick = () => {
      this.plugin.approvals.allow(key, { component: c.path, files: files.map(({ path, access }) => ({ path, access })), options: writes && options, at: Date.now() });
      this.plugin.redraw(key);
    };
  }
  private askAgain({ component, key }: Bound) {
    this.clear();
    this.containerEl.createEl("p", { text: `${component.path} did not finish opening last time, so it was not started.` });
    this.containerEl.createEl("button", { text: "Open anyway" }).onclick = () => { this.plugin.approvals.finished(key); void this.draw(); };
  }

  private look(variables: string[]): Look {
    const s = getComputedStyle(this.containerEl), dark = this.containerEl.ownerDocument.body.classList.contains("theme-dark");
    const values = variables.map((v) => [v, s.getPropertyValue(v)]).filter(([, value]) => value).map(([v, value]) => `${v}:${value}`).join(";");
    return { dark, vars: `#root{color-scheme:${dark ? "dark" : "light"}}:root{${values}}body{font:${s.fontSize}/${s.lineHeight} ${s.fontFamily};color:${s.color}}` };
  }

  private async show(bound: Bound, mine: number) {
    const { component: c, paths, options, key } = bound, { app, plugin } = this, { approvals, copies, readers } = plugin, { files } = c.manifest, names = Object.keys(files), sql = new OwnSql(names.some((n) => files[n].access === "write")), undo: (() => void)[] = [() => sql.close()];
    const close = () => undo.splice(0).forEach((f) => f());
    try {
      for (const name of names) await prepareFile(app, sql, paths[name], files[name]);
      const mds = names.filter((n) => files[n].type === "md"), readNotes = async () => {
        const read = await Promise.all(mds.map(async (n): Promise<[string, NoteFile]> => [n, await readMarkdown(app, paths[n])]));
        return Object.fromEntries(read);
      };
      let notes = await readNotes();
      const box = await sandbox(c.modules);
      if (mine !== this.turn) return close();
      this.clear();
      this.close = close;
      this.running = JSON.stringify(bound);

      let port: MessagePort | null = null;
      const tell = (m: ToFrame) => port?.postMessage(m);
      const variables = variablesIn(c.css + Object.values(c.modules).map((m) => m.code).join());
      const start = (): Start => ({ needs: Object.fromEntries(Object.entries(c.modules).map(([name, m]) => [name, m.needs])), entry: c.path, prepare: c.prepare, sqlite: names.filter((n) => files[n].type === "sqlite"), notes, options, css: c.css, look: this.look(variables) });

      let waiting = 0;
      const answer = async ({ id, op, file, args }: ToHost & { is: "ask" }, to: MessagePort) => {
        try {
          if (++waiting > MOST_WAITING) throw new Error("Too many requests at once");
          const r = judge(c.manifest, { op, file, args }), path = paths[r.file];
          const value = r.op === "query" ? await readers.query(sql, path, r.sql, r.values)
            : r.op === "run" ? await run(app, sql, copies, path, r.sql, r.values)
            : r.op === "write" ? await writeMarkdown(app, path, r.text, r.seen)
            : await setProperties(app, path, r.props);
          if (r.op !== "query") {
            shown.set(path, await stamp(path)); wrote = true;
            // Show it now. An applet that writes many times in a row is drawn once, after the last.
            const inARow = Date.now() - lastWrite < PAUSE_MS; lastWrite = Date.now();
            if (inARow) look(); else void lookNow();
          }
          to.postMessage({ id, value } satisfies ToFrame);
        } catch (e) { to.postMessage({ id, error: (e as Error).message } satisfies ToFrame); } finally { waiting--; }
      };
      const notOpen = later(8000, () => { if (box.isConnected) this.say("The sandbox did not open (frame-not-ready)"); });
      // Obsidian takes a block out of the page when it is scrolled away, and puts it back later. The browser then loads the frame anew, so each load is a new start.
      const connect = () => {
        const { port1: mine, port2 } = new MessageChannel();
        let drawn = false, height = 0;
        const fit = () => { box.style.height = `${Math.min(Math.max(height, 0), TALLEST) + 2}px`; };
        port?.close();
        port = mine;
        mine.onmessage = ({ data: m }: MessageEvent<ToHost>) => {
          if (m?.is === "ready") notOpen.stop();
          else if (m?.is === "drawn") { drawn = true; if (height) fit(); approvals.finished(key); }
          else if (m?.is === "height") { height = Number(m.height) || 0; if (drawn) fit(); }  // still empty before that: keep the old height, so the note does not jump
          else if (m?.is === "ask") void answer(m, mine);
        };
        approvals.starting(key);
        notOpen();
        box.contentWindow!.postMessage(start(), "*", [port2]);
        if (bar.isConnected) void reload();  // it starts from the files as they are now anyway
      };

      // What this applet writes is shown at once. What anything else writes is shown at once, or after a press of Reload.
      const watched = Object.values(paths), databases = names.filter((n) => files[n].type === "sqlite").map((n) => paths[n]), changed = new Set<string>();
      /** The state of each file that is on screen, or being drawn. Word of a change often comes twice, from Obsidian and from the check below. */
      const shown = new Map<string, string | undefined>();
      let wrote = false, lastWrite = 0, reloads = 0;
      // For a note, the time Obsidian knows: its text comes from Obsidian too, and may be older than the disk.
      const stat = async (path: string) => { const file = find(app, path); return file && (databases.includes(path) ? await app.vault.adapter.stat(file.path) : file.stat); };
      const stamp = async (path: string) => { const at = await stat(path); return at ? `${at.mtime}|${at.size}` : undefined; };
      const bar = createDiv({ cls: "fenced-applet-changed" }), what = bar.createSpan();
      bar.createEl("button", { text: "Reload" }).onclick = () => void reload();
      const reload = async () => {
        const mine = ++reloads;
        changed.clear(); wrote = false; bar.remove();
        try {
          for (const path of watched) {
            const at = await stat(path), now = at ? `${at.mtime}|${at.size}` : undefined;
            if (now === shown.get(path)) continue;
            // A second change within one tick of the file's clock would look the same, so do not rely on a time that is this new. Some disks count in whole seconds.
            if (at && Math.abs(Date.now() - at.mtime) > (at.mtime % 1000 ? 50 : 2000)) shown.set(path, now); else shown.delete(path);
          }
          const read = await readNotes();
          if (mine === reloads) tell({ notes: (notes = read) });
        } catch (e) { if (mine === reloads) this.say((e as Error).message); }
      };
      const lookNow = async () => {
        for (const path of changed) {
          const at = await stamp(path);
          if (at !== undefined && at === shown.get(path)) changed.delete(path);
          else if (at === undefined || (await openElsewhere(app, path))) return again();  // being replaced, or half written: keep what is shown until it is done
        }
        if (mine !== this.turn) return;
        if (wrote || [...changed].some(plugin.updates.auto)) return void reload();
        if (!changed.size) return;
        what.textContent = `${[...changed].join(", ")} changed.`;
        this.containerEl.prepend(bar);
      };
      const look = later(PAUSE_MS, lookNow);
      const again = later(1000, look);
      const onFile = (f: { path: string }) => { const path = f.path.normalize("NFC").replace(/-(wal|journal)$/, ""); if (watched.includes(path)) { changed.add(path); look(); } };
      const { vault } = app, events = [vault.on("modify", onFile), vault.on("create", onFile), vault.on("delete", onFile), vault.on("rename", onFile)];  // some programs replace the file instead of changing it
      this.recheck = look;
      // A mounted cloud folder may not report a change made on another computer, so also ask for the databases' times while the block is on screen.
      for (const path of databases) shown.set(path, await stamp(path));
      const check = window.setInterval(() => {
        if (box.isConnected && !box.ownerDocument.hidden) for (const path of databases) void stamp(path).then((at) => { if (at !== undefined && at !== shown.get(path) && !changed.has(path)) { changed.add(path); look(); } });
      }, CHECK_MS);
      undo.push(() => window.clearInterval(check));
      if (mine !== this.turn) return close();
      const onTheme = app.workspace.on("css-change", () => tell({ look: this.look(variables) }));
      undo.push(notOpen.stop, look.stop, again.stop, () => events.forEach((e) => vault.offref(e)), () => app.workspace.offref(onTheme), () => port?.close(), () => box.remove(), () => approvals.finished(key));

      box.addEventListener("load", connect);
      this.containerEl.append(box);
      notOpen();
    } catch (e) { close(); throw e; }
  }
}
