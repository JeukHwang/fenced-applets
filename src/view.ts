// One `applet` block on screen: ask, open the sandbox, and answer its requests.
import { MarkdownRenderChild, parseYaml } from "obsidian";
import { keyOf } from "./approvals.ts";
import { compile, type Component } from "./compile.ts";
import { find, prepareFile, query, readMarkdown, run, setProperties, Sql, writeMarkdown } from "./files.ts";
import type { Look, NoteFile, Start, ToFrame, ToHost } from "./frame.tsx";
import type FencedApplets from "./main.ts";
import { bind, judge } from "./note.ts";
import { sandbox, variablesIn } from "./sandbox.ts";

type Bound = { component: Component; paths: Record<string, string>; options: Record<string, unknown>; key: string };
const MOST_WAITING = 200, TALLEST = 20_000;

function later(ms: number, job: () => unknown) {
  let timer = 0;
  return Object.assign(() => { window.clearTimeout(timer); timer = window.setTimeout(job, ms); }, { stop: () => window.clearTimeout(timer) });
}

export class AppletView extends MarkdownRenderChild {
  private turn = 0;
  private close = () => {};
  private failed = false;
  /** What this block would run, whether it is running or still asking. */
  key = "";
  private used = new Set<string>();
  constructor(el: HTMLElement, private plugin: FencedApplets, private text: string) { super(el); }

  onload() {
    const redraw = later(200, () => this.draw());
    this.registerEvent(this.app.vault.on("modify", (f) => { if (this.failed ? f.path.endsWith(".md") : this.used.has(f.path.normalize("NFC"))) redraw(); }));
    this.register(redraw.stop);
    this.plugin.views.add(this);
    void this.draw();
  }
  onunload() { this.plugin.views.delete(this); this.turn = -1; this.close(); }
  private get app() { return this.plugin.app; }
  private clear() { this.close(); this.close = () => {}; this.containerEl.empty(); }
  private say(text: string) { this.clear(); this.failed = true; this.containerEl.createEl("p", { text, cls: "fenced-applet-error" }); }

  async draw() {
    const mine = ++this.turn, { approvals } = this.plugin;
    try {
      const { component: named, ...given } = (parseYaml(this.text) ?? {}) as Record<string, unknown>;
      const name = typeof named === "number" ? String(named) : named;
      if (typeof name !== "string" || !name) throw new Error("Write component: and the name of a note");
      const component = await compile(this.app, name, (this.used = new Set())), { paths, options } = bind(component.manifest, given);
      const bound = { component, paths, options, key: await keyOf(component, paths, options) };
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

  private async show({ component: c, paths, options, key }: Bound, mine: number) {
    const { app, plugin } = this, { approvals, copies } = plugin, { files } = c.manifest, names = Object.keys(files), sql = new Sql(), undo: (() => void)[] = [() => sql.stop()];
    const close = () => undo.splice(0).forEach((f) => f());
    try {
      for (const name of names) await prepareFile(app, sql, paths[name], files[name]);
      const mds = names.filter((n) => files[n].type === "md"), readNotes = async () => {
        const read = await Promise.all(mds.map(async (n): Promise<[string, NoteFile]> => [n, await readMarkdown(app, paths[n])]));
        return Object.fromEntries(read);
      };
      const notes = await readNotes(), box = await sandbox(c.modules);
      if (mine !== this.turn) return close();
      this.clear();
      this.close = close;

      const { port1: port, port2 } = new MessageChannel(), tell = (m: ToFrame) => port.postMessage(m);
      const variables = variablesIn(c.css + Object.values(c.modules).map((m) => m.code).join());
      const first: Start = { needs: Object.fromEntries(Object.entries(c.modules).map(([name, m]) => [name, m.needs])), entry: c.path, prepare: c.prepare, sqlite: names.filter((n) => files[n].type === "sqlite"), notes, options, css: c.css, look: this.look(variables) };

      let waiting = 0;
      const answer = async ({ id, op, file, args }: ToHost & { is: "ask" }) => {
        try {
          if (++waiting > MOST_WAITING) throw new Error("Too many requests at once");
          const r = judge(c.manifest, { op, file, args }), path = paths[r.file];
          const value = r.op === "query" ? await query(app, sql, path, r.sql, r.values)
            : r.op === "run" ? await run(app, sql, copies, path, r.sql, r.values)
            : r.op === "write" ? await writeMarkdown(app, path, r.text, r.seen)
            : await setProperties(app, path, r.props);
          tell({ id, value });
        } catch (e) { tell({ id, error: (e as Error).message }); } finally { waiting--; }
      };
      const notOpen = later(8000, () => this.say("The sandbox did not open (frame-not-ready)"));
      port.onmessage = ({ data: m }: MessageEvent<ToHost>) => {
        if (m?.is === "ready") notOpen.stop();
        else if (m?.is === "drawn") approvals.finished(key);
        else if (m?.is === "height") box.style.height = `${Math.min(Math.max(Number(m.height) || 0, 0), TALLEST) + 2}px`;
        else if (m?.is === "ask") void answer(m);
      };

      const refresh = later(100, async () => { try { tell({ notes: await readNotes() }); } catch (e) { this.say((e as Error).message); } });
      const onModify = app.vault.on("modify", (f) => { if (Object.values(paths).includes(f.path.normalize("NFC"))) refresh(); });
      const onTheme = app.workspace.on("css-change", () => tell({ look: this.look(variables) }));
      undo.push(notOpen.stop, refresh.stop, () => app.vault.offref(onModify), () => app.workspace.offref(onTheme), () => port.close(), () => box.remove(), () => approvals.finished(key));

      approvals.starting(key);
      box.addEventListener("load", () => box.contentWindow!.postMessage(first, "*", [port2]), { once: true });
      this.containerEl.append(box);
      notOpen();
    } catch (e) { close(); throw e; }
  }
}
