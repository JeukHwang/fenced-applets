// SQLite runs here, on a copy of the file, away from Obsidian's own thread: a query that never ends can be killed.
import initSqlJs from "sql.js/dist/sql-wasm-browser.js";
import type { Database, SqlJsStatic, SqlValue, Statement } from "sql.js";

export type { SqlValue };
/** `load` opens a database for the reads after it that bring no bytes of their own. */
export type Job = { load: Uint8Array } | { bytes?: Uint8Array; sql: string; args: SqlValue[]; write: boolean };
export type Rows = Record<string, SqlValue>[];
/** `kept`: the loaded database is still open, for the next read. */
export type Answer = { rows?: Rows; bytes?: Uint8Array; error?: string; kept?: boolean };

const MOST_ROWS = 100_000;

/** A row is an object, so some column names would lose or move a value without a word. Say so instead. */
function checkNames(names: string[]) {
  const twice = names.find((n, i) => names.indexOf(n) !== i);
  if (twice !== undefined) throw new Error(`Two columns are named "${twice}". Give each its own name with AS`);
  const kept = Object.keys(Object.fromEntries(names.map((n) => [n, 0]))), moved = kept.find((n, i) => n !== names[i]);  // JavaScript puts names that are whole numbers first
  if (moved !== undefined) throw new Error(`The column "${moved}" would not stay in its place, because its name is a number. Name it with AS, for example AS "in ${moved}"`);
}
/** SQLite's whole numbers go further than JavaScript's. A rounded id would find another row, or none. */
function readRow(statement: Statement) {
  const row = (statement.getAsObject as (params: null, config: { useBigInt: boolean }) => Record<string, SqlValue | bigint>).call(statement, null, { useBigInt: true });
  for (const [name, value] of Object.entries(row)) if (typeof value === "bigint") {
    if (!Number.isSafeInteger(Number(value))) throw new Error(`${value} in "${name}" is too big a number to read exactly. Read it as text: CAST(${name} AS TEXT) AS ${name}`);
    row[name] = Number(value);
  }
  return row as Rows[number];
}
let engine: Promise<SqlJsStatic>;

// Several applets read the loaded database, and none may change what another one sees: a PRAGMA, ATTACH or BEGIN would last. So it stays open only after
// one plain read that went well. (SQLite obeys some PRAGMAs while it only parses them, so what comes after an EXPLAIN or a semicolon counts too.)
const PLAIN = /^(?:\s|--[^\n]*\n|\/\*[\s\S]*?\*\/)*(?:select|with|values)\b/i;
let loaded: Database | null = null;

async function work(job: Job): Promise<Answer> {
  const { Database } = await engine;
  if ("load" in job) { loaded?.close(); loaded = null; loaded = new Database(job.load); return {}; }
  const { bytes, sql, args, write } = job, shared = !write && !bytes;
  if (shared && !loaded) throw new Error("No database is open");
  const db = shared ? loaded! : new Database(bytes);
  let kept = false;
  try {
    if (write && !args.length) { db.exec(sql); return { bytes: db.export() }; }
    if (!write) db.run("PRAGMA query_only = 1");
    const statements = db.iterateStatements(sql), { value: first, done } = statements.next(), rows: Rows = [];
    if (done) throw new Error("There is no SQL to run");
    first.bind(args);
    if (!write) checkNames(first.getColumnNames());
    while (first.step()) {
      if (rows.length >= MOST_ROWS) throw new Error(`More than ${MOST_ROWS} rows. Add a LIMIT`);
      if (!write) rows.push(readRow(first));
    }
    if (!statements.next().done) throw new Error(write ? "With values, run one statement at a time" : "query takes one statement");
    kept = shared && PLAIN.test(sql);
    return write ? { bytes: db.export() } : { rows, kept };
  } finally { if (!kept) { db.close(); if (shared) loaded = null; } }
}

self.onmessage = async ({ data }: MessageEvent<{ wasm: ArrayBuffer } | Job>) => {
  if ("wasm" in data) { engine = initSqlJs({ wasmBinary: data.wasm }); return; }
  self.postMessage(await work(data).catch((e): Answer => ({ error: (e as Error).message })));
};
