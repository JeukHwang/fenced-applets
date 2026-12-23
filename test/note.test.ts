import assert from "node:assert/strict";
import { test } from "node:test";
import { bind, cleanPath, judge, readManifest, readNote } from "../src/note.ts";

const m = readManifest(JSON.stringify({ files: { db: { type: "sqlite", access: "read" }, own: { type: "sqlite", access: "write" }, note: { type: "md", access: "write" } }, options: { sql: "text", n: "number?" } }));
const given = { db: "a.sqlite", own: "b.db", note: "c.md", sql: "x" };

test("a note is split on its headings, not on # inside code", () => {
  const n = readNote("# Purpose\nhi\n# Manifest\n```json\n{}\n```\n```ts\n# no\nexport default 1\n```\n# Code\n````tsx\n```\n# Code\n````\n```css\na{}\n```\n");
  assert.deepEqual(n, { manifest: { files: {}, options: {} }, prepare: "# no\nexport default 1\n", code: "```\n# Code\n", css: "a{}\n" });
  assert.equal(readNote("# Manifest\r\n```json\r\n{}\r\n```\r\n").manifest?.files && true, true);
});
test("a manifest with anything unknown is refused", () => {
  for (const bad of ["{", '{"network":true}', '{"files":{"a":{"type":"sqlite"}}}', '{"files":{"a":{"type":"dir","access":"read"}}}', '{"files":{"a":{"type":"md","access":"write","create":"x"}}}',
    '{"files":{"a":{"type":"sqlite","access":"read","create":"x"}}}', '{"files":{"component":{"type":"md","access":"read"}}}', '{"options":{"a":"path"}}', '{"files":{"a":{"type":"md","access":"read","any":1}}}'])
    assert.throws(() => readManifest(bad), undefined, bad);
});
test("a block must give what the manifest asks for, and nothing else", () => {
  assert.deepEqual(bind(m, given), { paths: { db: "a.sqlite", own: "b.db", note: "c.md" }, options: { sql: "x" } });
  for (const bad of [{ ...given, extra: 1 }, { ...given, db: undefined }, { ...given, n: "1" }, { ...given, note: "c.sqlite" }, { ...given, db: "secret.md" }, { ...given, toString: "x" }]) assert.throws(() => bind(m, bad), undefined, JSON.stringify(bad));
});
test("hidden files cannot be named", () => {
  assert.equal(cleanPath(" /a/b.md "), "a/b.md");
  for (const bad of [".obsidian/x.db", "a/../b.md", "a/.trash/b.md"]) assert.throws(() => cleanPath(bad));
});
test("judge allows exactly what the manifest says", () => {
  for (const ok of [["query", "db", ["s", []]], ["run", "own", ["s", [1, null, "a", new Uint8Array(1)]]], ["write", "note", ["new", "old"]], ["set", "note", [{ a: 1 }]]]) assert.equal(judge(m, { op: ok[0], file: ok[1], args: ok[2] }).op, ok[0]);
  assert.deepEqual(judge(m, { op: "run", file: "own", args: ["s", [1], "extra"] }), { op: "run", file: "own", sql: "s", values: [1] });
  for (const bad of [["run", "db", ["s", []]], ["query", "other", ["s", []]], ["query", "toString", ["s", []]], ["constructor", "db", ["s", []]], ["write", "db", ["s", "s"]], ["query", "note", ["s", []]],
    ["query", "db", [1, []]], ["query", "db", ["s", [{}]]], ["query", "db", ["s"]], ["write", "note", ["new"]], ["set", "note", [[1]]], ["query", "db", null], [null, null, null]])
    assert.throws(() => judge(m, { op: bad[0], file: bad[1], args: bad[2] }), undefined, JSON.stringify(bad));
});
