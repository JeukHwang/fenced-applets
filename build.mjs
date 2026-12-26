// The frame and the SQL worker are bundled to text first, then packed into main.js. Nothing is fetched at run time.
import { copyFile, readFile } from "node:fs/promises";
import { build } from "esbuild";

// React can add <script src> elements to a page. The sandbox's policy refuses them, so take that out: React adds an inert <template> instead.
const noScriptLoading = {
  name: "no-script-loading",
  setup({ onLoad }) {
    onLoad({ filter: /react-dom-client\.production\.js$/ }, async ({ path }) => {
      const parts = (await readFile(path, "utf8")).split('createElement("script")');
      if (parts.length !== 4) throw new Error(`react-dom changed: ${parts.length - 1} places add a script, not 3. Check them and update build.mjs`);
      return { contents: parts.join('createElement("template")'), loader: "js" };
    });
  },
};

const base = { bundle: true, minify: true, platform: "browser", target: "es2022", jsx: "automatic", define: { "process.env.NODE_ENV": '"production"' }, logLevel: "warning" };
await build({ ...base, entryPoints: ["src/frame.tsx"], format: "iife", outfile: "build/frame.txt", plugins: [noScriptLoading] });
await build({ ...base, entryPoints: ["src/sql.worker.ts"], format: "iife", outfile: "build/sql.worker.txt" });
await build({ ...base, entryPoints: ["src/main.ts"], format: "cjs", outfile: "main.js", external: ["obsidian"], loader: { ".wasm": "binary", ".css": "text", ".txt": "text" } });
// example/vault opens as it is, so it holds its own copy of the plugin. A link would not survive a ZIP download or Windows.
for (const file of ["main.js", "manifest.json", "styles.css"]) await copyFile(file, `example/vault/.obsidian/plugins/fenced-applets/${file}`);
