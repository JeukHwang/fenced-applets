// Turn a component note, and the component notes it imports, into plain JavaScript.
import type { App, MetadataCache, TFile } from "obsidian";
import { transform } from "sucrase";
import { find } from "./files.ts";
import { readNote, type Manifest } from "./note.ts";

export type Modules = Record<string, { code: string; needs: Record<string, string> }>;
export type Component = { path: string; modules: Modules; prepare: string | null; css: string; manifest: Manifest };

/** Is there an applet in this note? One that cannot be read counts, so that the user sees what is wrong with it. */
async function isApplet(app: App, file: TFile) {
  try { return !!readNote(await app.vault.cachedRead(file)).code; } catch { return true; }
}
/** A component is named by its note's path, or by its name. If more notes have that name: the one an Obsidian link would open if it has an applet in it, or else the one with the shortest path that has. */
async function findNote(app: App, name: string): Promise<TFile> {
  const want = name.trim().replace(/\.md$/, "").normalize("NFC"), note = `${want}.md`, exact = find(app, note);
  if (exact && want.includes("/")) return exact;
  // Obsidian's own list of files by name. It is not in the documentation, so do without it if it goes away.
  const cache = app.metadataCache as MetadataCache & { uniqueFileLookup?: { get?: (name: string) => TFile[] | null | undefined } };
  const end = `/${note.toLowerCase()}`, named = cache.uniqueFileLookup?.get?.(end.split("/").pop()!) ?? [];
  const same = named.filter((f) => `/${f.path.normalize("NFC").toLowerCase()}`.endsWith(end)).sort((a, b) => a.path.length - b.path.length || a.path.localeCompare(b.path));
  const found = [exact, cache.getFirstLinkpathDest(note, ""), ...same].filter((f) => f?.extension === "md") as TFile[];
  if (!found.length) throw new Error(`No note named "${want}"`);
  for (const file of new Set(found)) if (await isApplet(app, file)) return file;
  return found[0];
}

function toJs(source: string, where: string) {
  try { return transform(source, { transforms: ["typescript", "jsx", "imports"], jsxRuntime: "automatic", production: true }).code; }
  catch (e) { throw new Error(`${where}: ${(e as Error).message}`); }
}

/** A file's name without its folders, to compare: Obsidian finds notes without regard to case. */
export const nameOf = (path: string) => path.normalize("NFC").toLowerCase().split("/").pop()!.replace(/\.md$/, "");

/** `used` fills up with the path of every note read, so the caller can watch them, and `sought` with the name of every note looked for, found or not. */
export async function compile(app: App, name: string, used: Set<string>, sought: Set<string>): Promise<Component> {
  const modules: Modules = {};
  let css = "";
  const look = (name: string) => { sought.add(nameOf(name.trim())); return findNote(app, name); };
  async function add(key: string, source: string, where: string) {
    const code = toJs(source, where), needs: Record<string, string> = {};
    modules[key] = { code, needs };
    for (const [, to] of code.matchAll(/require\(['"]\.\/([^'"]+)['"]\)/g)) needs[`./${to}`] = (await open(await look(to))).path;
  }
  async function open(file: TFile) {
    const path = file.path.normalize("NFC");
    used.add(path);
    const note = readNote(await app.vault.cachedRead(file));
    if (!note.code) throw new Error(`${path}: no tsx block under # Code. If the applet is another note with this name, write its path in component`);
    if (!modules[path]) { css += note.css; await add(path, note.code, path); }
    return { path, note };
  }
  const { path, note } = await open(await look(name)), prepare = note.prepare ? `${path}#manifest` : null;
  if (!note.manifest) throw new Error(`${path}: no json block under # Manifest`);
  if (prepare) await add(prepare, note.prepare, `${path}, # Manifest`);
  return { path, modules, prepare, css, manifest: note.manifest };
}
