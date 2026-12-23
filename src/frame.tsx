// Runs inside the sandbox. It talks to the plugin through one port, turns the files into params, and draws the applet.
import * as React from "react";
import * as jsx from "react/jsx-runtime";
import { createRoot } from "react-dom/client";
import type { Modules } from "./compile.ts";

// The page policy does not cover WebRTC, and it can send data out. Remove it before any applet code runs.
for (const name of ["RTCPeerConnection", "webkitRTCPeerConnection"]) delete (globalThis as Record<string, unknown>)[name];

export type Look = { vars: string; dark: boolean };
export type Start = { modules: Modules; entry: string; prepare: string | null; sqlite: string[]; notes: Record<string, NoteFile>; options: Record<string, unknown>; css: string; look: Look };
export type NoteFile = { text: string; properties: Record<string, unknown> };
export type ToFrame = { id: number; value?: unknown; error?: string } | { look: Look } | { notes: Record<string, NoteFile> };
export type ToHost = { is: "ready" } | { is: "drawn" } | { is: "height"; height: number } | { is: "ask"; id: number; op: string; file: string; args: unknown[] };

const root = document.getElementById("root")!;
const Problem = ({ error }: { error: unknown }) => <p className="applet-error">{(error as Error)?.message ?? String(error)}</p>;
class Catch extends React.Component<{ children: React.ReactNode }, { error: unknown }> {
  state = { error: null as unknown };
  static getDerivedStateFromError = (error: unknown) => ({ error });
  render() { return this.state.error ? <Problem error={this.state.error} /> : this.props.children; }
}
function style(text: string) {
  const el = document.head.appendChild(document.createElement("style"));
  el.textContent = text;
  return el;
}

function start(data: Start, port: MessagePort) {
  const tell = (m: ToHost) => port.postMessage(m), app = createRoot(root), waiting = new Map<number, { yes(v: any): void; no(e: Error): void }>();
  let asked = 0, turn = 0, notes = data.notes;
  const ask = (op: string, file: string, ...args: unknown[]) => new Promise<any>((yes, no) => { waiting.set(++asked, { yes, no }); tell({ is: "ask", id: asked, op, file, args }); });

  const vars = style(data.look.vars);
  style(data.css);
  const wear = (look: Look) => { vars.textContent = look.vars; document.body.className = look.dark ? "theme-dark" : "theme-light"; };
  wear(data.look);

  const loaded = new Map<string, { exports: any }>(), given: Record<string, unknown> = { react: React, "react/jsx-runtime": jsx };
  function load(name: string): any {
    if (loaded.has(name)) return loaded.get(name)!.exports;
    const { code, needs } = data.modules[name], module = { exports: {} as any };
    loaded.set(name, module);
    const require = (x: string) => {
      if (Object.hasOwn(needs, x)) return load(needs[x]);
      if (Object.hasOwn(given, x)) return given[x];
      throw new Error(`Cannot import "${x}". Only react and ./other-components are here`);
    };
    new Function("require", "module", "exports", code)(require, module, module.exports);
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
      write: (text: string) => { const was = seen; seen = text; return ask("write", file, text, was).catch((e) => { seen = was; throw e; }); },
    };
  }

  async function draw() {
    const mine = ++turn;
    let view: React.ReactNode;
    try {
      const View = load(data.entry).default, prepare = data.prepare && load(data.prepare).default;
      if (typeof View !== "function") throw new Error("Code must export default a function");
      const files = { ...Object.fromEntries(data.sqlite.map((f) => [f, sqlite(f)])), ...Object.fromEntries(Object.entries(notes).map(([f, n]) => [f, markdown(f, n)])) };
      const params = prepare ? await prepare(files, data.options) : { ...files, ...data.options };
      view = <Catch><View {...params} /></Catch>;
    } catch (error) { view = <Problem error={error} />; }
    if (mine !== turn) return;
    app.render(view);
    setTimeout(() => tell({ is: "drawn" }), 50);
  }

  port.onmessage = ({ data: m }: MessageEvent<ToFrame>) => {
    if ("id" in m) { const w = waiting.get(m.id); waiting.delete(m.id); if (m.error === undefined) w?.yes(m.value); else w?.no(new Error(m.error)); }
    else if ("look" in m) wear(m.look);
    else { notes = m.notes; void draw(); }
  };
  new ResizeObserver(() => tell({ is: "height", height: Math.ceil(root.getBoundingClientRect().height) })).observe(root);
  tell({ is: "ready" });
  void draw();
}

window.addEventListener("message", function first({ data, ports: [port] }: MessageEvent<Start>) {
  if (!port) return;
  window.removeEventListener("message", first);
  start(data, port);
});
