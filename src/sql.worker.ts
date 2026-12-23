// SQLite runs here, on a copy of the file, away from Obsidian's own thread: a query that never ends can be killed.
import initSqlJs from "sql.js/dist/sql-wasm-browser.js";
import type { SqlJsStatic, SqlValue } from "sql.js";

export type Job = { bytes?: Uint8Array; sql: string; args: SqlValue[]; write: boolean };
export type Rows = Record<string, SqlValue>[];
export type Answer = { rows?: Rows; bytes?: Uint8Array; error?: string };

const MOST_ROWS = 100_000;
let engine: Promise<SqlJsStatic>;

async function work({ bytes, sql, args, write }: Job): Promise<Answer> {
  const db = new (await engine).Database(bytes);
  try {
    if (write && !args.length) { db.exec(sql); return { bytes: db.export() }; }
    if (!write) db.run("PRAGMA query_only = 1");
    const statements = db.iterateStatements(sql), { value: first, done } = statements.next(), rows: Rows = [];
    if (done) throw new Error("There is no SQL to run");
    first.bind(args);
    while (first.step()) {
      if (rows.length >= MOST_ROWS) throw new Error(`More than ${MOST_ROWS} rows. Add a LIMIT`);
      rows.push(first.getAsObject());
    }
    if (!statements.next().done) throw new Error(write ? "With values, run one statement at a time" : "query takes one statement");
    return write ? { bytes: db.export() } : { rows };
  } finally { db.close(); }
}

self.onmessage = async ({ data }: MessageEvent<{ wasm: ArrayBuffer } | Job>) => {
  if ("wasm" in data) { engine = initSqlJs({ wasmBinary: data.wasm }); return; }
  self.postMessage(await work(data).catch((e): Answer => ({ error: (e as Error).message })));
};
