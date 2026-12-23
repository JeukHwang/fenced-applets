// The frame and the SQL worker are bundled to text first, then packed into main.js. Nothing is fetched at run time.
import { build } from "esbuild";

const base = { bundle: true, minify: true, platform: "browser", target: "es2022", jsx: "automatic", define: { "process.env.NODE_ENV": '"production"' }, logLevel: "warning" };
await build({ ...base, entryPoints: ["src/frame.tsx"], format: "iife", outfile: "build/frame.txt" });
await build({ ...base, entryPoints: ["src/sql.worker.ts"], format: "iife", outfile: "build/sql.worker.txt" });
await build({ ...base, entryPoints: ["src/main.ts"], format: "cjs", outfile: "main.js", external: ["obsidian"], loader: { ".wasm": "binary", ".css": "text", ".txt": "text" } });
