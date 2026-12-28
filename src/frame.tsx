// Runs inside the sandbox. It talks to the plugin through one port, turns the files into params, and draws the applet.
import * as React from "react";
import * as jsx from "react/jsx-runtime";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";

export type Look = { vars: string; dark: boolean };
export type Start = { needs: Record<string, Record<string, string>>; entry: string; prepare: string | null; sqlite: string[]; notes: Record<string, NoteFile>; options: Record<string, unknown>; css: string; look: Look };
export type NoteFile = { text: string; properties: Record<string, unknown> };
export type ToFrame = { id: number; value?: unknown; error?: string } | { look: Look } | { notes: Record<string, NoteFile> };
export type ToHost = { is: "ready" } | { is: "drawn" } | { is: "height"; height: number } | { is: "ask"; id: number; op: string; file: string; args: unknown[] };

const root = window.document.getElementById("root")!;
const Problem = ({ error }: { error: unknown }) => <p className="applet-error">{(error as Error)?.message ?? String(error)}</p>;
class Catch extends React.Component<{ children: React.ReactNode }, { error: unknown }> {
  state = { error: null as unknown };
  static getDerivedStateFromError = (error: unknown) => ({ error });
  render() { return this.state.error ? <Problem error={this.state.error} /> : this.props.children; }
}
/** This page is the applet's own, so Obsidian's styles.css does not reach it. */
function style(text: string) {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(text);
  window.document.adoptedStyleSheets.push(sheet);
  return sheet;
}
type Params = Record<string, unknown>;
type Module = { exports: Record<string, unknown> };
type Run = (require: (name: string) => unknown, module: Module, exports: Module["exports"]) => void;
declare global { interface Window { applet?: Record<string, Run> } }  // the applet's code: sandbox.ts puts it in the page as a script

let broken = "The code did not load";
window.addEventListener("error", (e) => { if (!window.applet) broken = e.message; });

function start(data: Start, port: MessagePort) {
  const tell = (m: ToHost) => port.postMessage(m), app = createRoot(root), waiting = new Map<number, { yes(v: unknown): void; no(e: Error): void }>();
  let asked = 0, turn = 0, notes = data.notes;
  const ask = (op: string, file: string, ...args: unknown[]) => new Promise<unknown>((yes, no) => { waiting.set(++asked, { yes, no }); tell({ is: "ask", id: asked, op, file, args }); });

  const vars = style(data.look.vars);
  style(data.css);
  const wear = (look: Look) => { vars.replaceSync(look.vars); window.document.body.className = look.dark ? "theme-dark" : "theme-light"; };
  wear(data.look);

  const loaded = new Map<string, Module>(), given: Record<string, unknown> = { react: React, "react/jsx-runtime": jsx };
  function load(name: string): Module["exports"] {
    const before = loaded.get(name);
    if (before) return before.exports;
    const needs = data.needs[name], module: Module = { exports: {} };
    loaded.set(name, module);
    const require = (x: string) => {
      if (Object.hasOwn(needs, x)) return load(needs[x]);
      if (Object.hasOwn(given, x)) return given[x];
      throw new Error(`Cannot import "${x}". Only react and ./other-components are here`);
    };
    if (!window.applet) throw new Error(broken);
    window.applet[name](require, module, module.exports);
    return module.exports;
  }

  const sqlite = (file: string) => ({
    query: (sql: string, args: unknown[] = []) => ask("query", file, sql, args),
    run: (sql: string, args: unknown[] = []) => ask("run", file, sql, args),
  });
  function markdown(file: string, note: NoteFile) {
    let seen = note.text;
    return {
      ...note,
      set: (props: object) => ask("set", file, props),
      write: (text: string) => { const was = seen; seen = text; return ask("write", file, text, was).catch((e: unknown) => { seen = was; throw e; }); },
    };
  }

  async function draw() {
    const mine = ++turn;
    let view: React.ReactNode;
    try {
      const View = load(data.entry).default as React.ComponentType<Params>, prepare = data.prepare ? (load(data.prepare).default as (files: Params, options: Params) => Params | Promise<Params>) : null;
      if (typeof View !== "function") throw new Error("Code must export default a function");
      if (prepare && typeof prepare !== "function") throw new Error("The ts block under # Manifest must export default a function");
      const files: Params = { ...Object.fromEntries(data.sqlite.map((f) => [f, sqlite(f)])), ...Object.fromEntries(Object.entries(notes).map(([f, n]) => [f, markdown(f, n)])) };
      const params: Params = prepare ? await prepare(files, data.options) : { ...files, ...data.options };
      view = <Catch><View {...params} /></Catch>;
    } catch (error) { view = <Problem error={error} />; }
    if (mine !== turn) return;
    flushSync(() => app.render(view));
    measure();
    // An applet that asks for its rows only now is about to grow. Wait a moment, or a block that is scrolled back to would shrink and grow again.
    if (waiting.size) window.setTimeout(() => tell({ is: "drawn" }), 50); else tell({ is: "drawn" });
  }

  port.onmessage = ({ data: m }: MessageEvent<ToFrame>) => {
    if ("id" in m) { const w = waiting.get(m.id); waiting.delete(m.id); if (m.error === undefined) w?.yes(m.value); else w?.no(new Error(m.error)); }
    else if ("look" in m) wear(m.look);
    else { notes = m.notes; void draw(); }
  };
  let height = -1;
  const measure = () => { const now = Math.ceil(root.getBoundingClientRect().height); if (now !== height) tell({ is: "height", height: (height = now) }); };
  new ResizeObserver(measure).observe(root);
  // The browser does not run a ResizeObserver in a frame that is out of sight. What is drawn there must still get its height, or the note jumps when it is scrolled to.
  new MutationObserver(measure).observe(root, { subtree: true, childList: true, characterData: true, attributes: true });
  tell({ is: "ready" });
  void draw();
}

window.addEventListener("message", function first({ data, ports: [port] }: MessageEvent<Start>) {
  if (!port) return;
  window.removeEventListener("message", first);
  start(data, port);
});
