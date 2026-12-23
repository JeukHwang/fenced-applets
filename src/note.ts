// The note format and the permission check. Text only: nothing here touches Obsidian or a file.
import type { SqlValue } from "sql.js";

export type Access = "read" | "write";
export type FileRule = { type: "sqlite" | "md"; access: Access; create?: string };
export type Manifest = { files: Record<string, FileRule>; options: Record<string, string> };
export type Note = { manifest: Manifest | null; prepare: string; code: string; css: string };

const OPTION = /^(text|number|boolean)\??$/;
const RESERVED = ["component", "__proto__"];

/** Split on first-level headings. A `# line` inside a code block is not a heading. */
function sections(md: string) {
  const out: Record<string, string> = {};
  let name = "", fence = "";
  for (const line of md.split(/\r?\n/)) {
    const ticks = /^`{3,}/.exec(line)?.[0];
    const heading = !fence && !ticks && /^# +(.+?)\s*$/.exec(line);
    if (ticks && !fence) fence = ticks;
    else if (ticks && line.trim() === fence) fence = "";
    if (heading) out[(name = heading[1].toLowerCase())] ??= "";
    else if (name) out[name] += line + "\n";
  }
  return out;
}

const blocks = (text = "", ...langs: string[]) =>
  [...text.matchAll(/^(`{3,})(\w+)[^\n]*\n([\s\S]*?)^\1[ \t]*$/gm)].filter((m) => langs.includes(m[2])).map((m) => m[3]).join("\n");

function onlyKeys(where: string, value: object, allowed: string[]) {
  const extra = Object.keys(value).find((k) => !allowed.includes(k));
  if (extra) throw new Error(`${where}: unknown key "${extra}"`);
}

export function readManifest(text: string): Manifest {
  let raw: Partial<Manifest> | null;
  try { raw = JSON.parse(text) as Partial<Manifest> | null; } catch (e) { throw new Error(`Manifest: ${(e as Error).message}`); }
  onlyKeys("Manifest", raw ?? {}, ["files", "options"]);
  const { files = {}, options = {} } = raw ?? {};
  for (const [name, rule] of Object.entries(files)) {
    const where = `files.${name}`;
    if (RESERVED.includes(name)) throw new Error(`${where}: this name is taken`);
    onlyKeys(where, rule ?? {}, ["type", "access", "create"]);
    if (rule?.type !== "sqlite" && rule?.type !== "md") throw new Error(`${where}: type must be "sqlite" or "md"`);
    if (rule.access !== "read" && rule.access !== "write") throw new Error(`${where}: access must be "read" or "write"`);
    if (rule.create !== undefined && (typeof rule.create !== "string" || rule.type !== "sqlite" || rule.access !== "write")) throw new Error(`${where}: create is SQL, for a writable sqlite file`);
  }
  for (const [name, type] of Object.entries(options)) {
    if (RESERVED.includes(name) || name in files) throw new Error(`options.${name}: this name is taken`);
    if (!OPTION.test(String(type))) throw new Error(`options.${name}: must be text, number or boolean, with ? at the end if it may be left out`);
  }
  return { files, options };
}

export function readNote(md: string): Note {
  const { manifest, code } = sections(md), json = blocks(manifest, "json");
  return { manifest: json ? readManifest(json) : null, prepare: blocks(manifest, "ts", "tsx"), code: blocks(code, "tsx", "ts", "jsx"), css: blocks(code, "css") };
}

/** Match what an `applet` block gives with what the manifest asks for. */
export function bind(m: Manifest, given: Record<string, unknown>) {
  const paths: Record<string, string> = {}, options: Record<string, unknown> = {};
  for (const name of Object.keys(given)) if (!Object.hasOwn(m.files, name) && !Object.hasOwn(m.options, name)) throw new Error(`"${name}" is not in the manifest`);
  for (const [name, rule] of Object.entries(m.files)) {
    const path = given[name];
    if (typeof path !== "string" || !path.trim()) throw new Error(`${name}: give the path of a ${rule.type} file`);
    paths[name] = cleanPath(path);
    if ((rule.type === "md") !== /\.md$/i.test(paths[name])) throw new Error(`${name}: ${paths[name]} is not a ${rule.type} file`);
  }
  for (const [name, declared] of Object.entries(m.options)) {
    const type = declared.replace("?", ""), value = given[name] ?? undefined;
    if (value === undefined) { if (declared.endsWith("?")) continue; throw new Error(`${name}: missing (${type})`); }
    const plain = typeof value === "string" || typeof value === "number" || typeof value === "boolean";
    if (!plain || (type !== "text" && typeof value !== type)) throw new Error(`${name}: must be ${type}`);
    options[name] = type === "text" ? String(value) : value;
  }
  return { paths, options };
}

/** One spelling per file: macOS may store a name decomposed (NFD). Hidden folders such as .obsidian are never reachable. */
export function cleanPath(path: string) {
  const clean = path.trim().replace(/^\/+/, "").normalize("NFC");
  if (clean.split("/").some((part) => part.startsWith("."))) throw new Error(`${clean}: hidden files and ".." are not allowed`);
  return clean;
}

export type Request =
  | { op: "query"; file: string; sql: string; values: SqlValue[] }
  | { op: "run"; file: string; sql: string; values: SqlValue[] }
  | { op: "write"; file: string; text: string; seen: string }
  | { op: "set"; file: string; props: Record<string, unknown> };

const NEEDS: Record<FileRule["type"], Record<string, Access>> = { sqlite: { query: "read", run: "write" }, md: { set: "write", write: "write" } };
const LONGEST = 10_000_000;
const isText = (v: unknown): v is string => typeof v === "string" && v.length <= LONGEST;
const isValue = (v: unknown): v is SqlValue => v === null || typeof v === "number" || typeof v === "boolean" || isText(v) || (v instanceof Uint8Array && v.length <= LONGEST);
const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/** Every request from a sandbox passes here. It throws unless the manifest allows exactly this, and only what it returns is carried out. */
export function judge(m: Manifest, asked: { op?: unknown; file?: unknown; args?: unknown }): Request {
  const op = typeof asked.op === "string" ? asked.op : "", file = typeof asked.file === "string" ? asked.file : "";
  const rule = Object.hasOwn(m.files, file) ? m.files[file] : null;
  if (!rule) throw new Error(`"${file}" is not in the manifest`);
  const needs = Object.hasOwn(NEEDS[rule.type], op) ? NEEDS[rule.type][op] : null;
  if (!needs) throw new Error(`"${op}" is not something a ${rule.type} file can do`);
  if (needs === "write" && rule.access !== "write") throw new Error(`${file} is read-only`);
  const [a, b] = Array.isArray(asked.args) ? (asked.args as unknown[]) : [];
  if ((op === "query" || op === "run") && isText(a) && Array.isArray(b) && b.every(isValue)) return { op, file, sql: a, values: b };
  if (op === "write" && isText(a) && isText(b)) return { op, file, text: a, seen: b };
  if (op === "set" && isObject(a)) return { op, file, props: a };
  throw new Error(`${op}: wrong arguments`);
}
