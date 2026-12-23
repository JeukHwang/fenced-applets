// What the owner said yes to. Kept in this device's local storage, so it never travels with a synced vault.
import type { App } from "obsidian";
import type { Component } from "./compile.ts";
import type { Access } from "./note.ts";

export type Approval = { component: string; files: { path: string; access: Access }[]; options: Record<string, unknown> | false; at: number };
type Saved = { approved: Record<string, Approval>; unfinished: string[] };
const KEY = "fenced-applets";

/** The answer holds for this code, this manifest and these files. If the applet can write, also for these options: they may steer what it writes. */
export async function keyOf(c: Component, paths: Record<string, string>, options: Record<string, unknown>) {
  const writes = Object.values(c.manifest.files).some((f) => f.access === "write");
  const all = JSON.stringify([c.path, c.modules, c.prepare, c.css, c.manifest, paths, writes && options]);
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(all));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

export class Approvals {
  private saved: Saved;
  private frozen: Set<string>;
  constructor(private app: App, private onChange: () => void) {
    this.saved = { approved: {}, unfinished: [], ...(app.loadLocalStorage(KEY) as Partial<Saved> | null) };
    this.frozen = new Set(this.saved.unfinished);
  }
  private save() { this.app.saveLocalStorage(KEY, this.saved); }
  has = (key: string) => Object.hasOwn(this.saved.approved, key);
  list = () => Object.entries(this.saved.approved).sort(([, a], [, b]) => b.at - a.at);
  /** One answer for each use: saying yes to a new version of the code forgets the old one. */
  allow(key: string, approval: Approval) {
    const use = (a: Approval) => JSON.stringify([a.component, a.files.map((f) => f.path), a.options]);
    for (const [k, a] of this.list()) if (use(a) === use(approval)) delete this.saved.approved[k];
    this.saved.approved[key] = approval;
    this.save();
    this.onChange();
  }
  revoke(key: string) { delete this.saved.approved[key]; this.save(); this.onChange(); }
  /** Marked before an applet starts and cleared once it has drawn. A mark left from the last run of Obsidian means that the applet froze it. */
  froze = (key: string) => this.frozen.has(key);
  starting(key: string) { this.saved.unfinished = [...new Set([...this.saved.unfinished, key])]; this.save(); }
  finished(key: string) {
    this.frozen.delete(key);
    if (this.saved.unfinished.includes(key)) { this.saved.unfinished = this.saved.unfinished.filter((k) => k !== key); this.save(); }
  }
}
