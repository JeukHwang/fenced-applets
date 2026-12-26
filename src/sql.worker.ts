// SQLite runs here, on a copy of the file, away from Obsidian's own thread: a query that never ends can be killed.
import initSqlJs from "sql.js/dist/sql-wasm-browser.js";
import type { SqlJsStatic, SqlValue, Statement } from "sql.js";

export type Job = { bytes?: Uint8Array; sql: string; args: SqlValue[]; write: boolean };
export type Rows = Record<string, SqlValue>[];
export type Answer = { rows?: Rows; bytes?: Uint8Array; error?: string };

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

async function work({ bytes, sql, args, write }: Job): Promise<Answer> {
  const db = new (await engine).Database(bytes);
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
    return write ? { bytes: db.export() } : { rows };
  } finally { db.close(); }
}

self.onmessage = async ({ data }: MessageEvent<{ wasm: ArrayBuffer } | Job>) => {
  if ("wasm" in data) { engine = initSqlJs({ wasmBinary: data.wasm }); return; }
  self.postMessage(await work(data).catch((e): Answer => ({ error: (e as Error).message })));
};
