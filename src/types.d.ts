declare module "*.wasm" { const bytes: Uint8Array; export default bytes; }
declare module "*.css" { const text: string; export default text; }
declare module "*.txt" { const text: string; export default text; }
declare module "sql.js/dist/sql-wasm-browser.js" { const init: typeof import("sql.js").default; export default init; }
