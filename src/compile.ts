// Turn a component note, and the component notes it imports, into plain JavaScript.
import type { App, TFile } from "obsidian";
import { transform } from "sucrase";
import { readNote, type Manifest } from "./note.ts";

export type Modules = Record<string, { code: string; needs: Record<string, string> }>;
export type Component = { path: string; modules: Modules; prepare: string | null; css: string; manifest: Manifest };

/** A component is named by its note's name, or by its path when two notes share the name. */
function findNote(app: App, name: string): TFile {
  const want = name.trim().replace(/\.md$/, "").normalize("NFC"), notes = app.vault.getMarkdownFiles();
  const is = (f: TFile) => f.path.normalize("NFC").slice(0, -3) === want, named = notes.filter((f) => f.basename.normalize("NFC") === want);
  const found = notes.find(is) ?? named[0];
  if (!found) throw new Error(`No note named "${want}"`);
  if (!is(found) && named.length > 1) throw new Error(`Several notes are named "${want}". Give the path: ${named.map((f) => f.path).join(", ")}`);
  return found;
}

function toJs(source: string, where: string) {
  try { return transform(source, { transforms: ["typescript", "jsx", "imports"], jsxRuntime: "automatic", production: true }).code; }
  catch (e) { throw new Error(`${where}: ${(e as Error).message}`); }
}

/** `used` fills up with the path of every note read, so the caller can watch them. */
export async function compile(app: App, name: string, used: Set<string>): Promise<Component> {
  const modules: Modules = {};
  let css = "";
  async function add(key: string, source: string, where: string) {
    const code = toJs(source, where), needs: Record<string, string> = {};
    modules[key] = { code, needs };
    for (const [, to] of code.matchAll(/require\(['"]\.\/([^'"]+)['"]\)/g)) needs[`./${to}`] = (await open(findNote(app, to))).path;
  }
  async function open(file: TFile) {
    const path = file.path.normalize("NFC");
    used.add(path);
    const note = readNote(await app.vault.cachedRead(file));
    if (!note.code) throw new Error(`${path}: no tsx block under # Code`);
    if (!modules[path]) { css += note.css; await add(path, note.code, path); }
    return { path, note };
  }
  const { path, note } = await open(findNote(app, name)), prepare = note.prepare ? `${path}#manifest` : null;
  if (!note.manifest) throw new Error(`${path}: no json block under # Manifest`);
  if (prepare) await add(prepare, note.prepare, `${path}, # Manifest`);
  return { path, modules, prepare, css, manifest: note.manifest };
}
