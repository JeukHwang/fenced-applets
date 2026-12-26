// Draws every block of example/vault/Gallery.md with the built main.js in the test page, in light mode, and saves a picture of each. `npm run shots`
import fs from "node:fs";
import { chromium } from "playwright";

const here = new URL("../", import.meta.url), text = (p) => fs.readFileSync(new URL(p, here), "utf8"), dark = process.argv.includes("dark");
const out = new URL(dark ? "test/out/" : "docs/gallery/", here); fs.mkdirSync(out, { recursive: true });
const vault = new URL("example/vault/", here), readme = text("README.md");
const files = Object.fromEntries(fs.readdirSync(vault, { recursive: true }).filter((f) => /\.(md|sqlite)$/.test(f)).map((f) => [f, f.endsWith(".md") ? text(`example/vault/${f}`) : [...fs.readFileSync(new URL(f, vault))]]));
const blocks = [...text("example/vault/Gallery.md").matchAll(/^```applet\n([\s\S]*?)^```$/gm)].map((m) => [/component: (\w+)/.exec(m[1])[1], m[1]]);
// The colours of Obsidian's default theme
const theme = dark ? "--background-primary:#1e1e1e;--background-secondary:#262626;--background-modifier-border:#363636;--background-modifier-form-field:#2a2a2a;--text-normal:#dadada;--text-muted:#b3b3b3;--text-faint:#666;--interactive-normal:#363636;--interactive-hover:#3f3f3f"
  : "--background-primary:#fff;--background-secondary:#f6f6f6;--background-modifier-border:#e0e0e0;--background-modifier-form-field:#fff;--text-normal:#222;--text-muted:#5c5c5c;--text-faint:#ababab;--interactive-normal:#fff;--interactive-hover:#fafafa";
const page = `<!doctype html><body class="theme-${dark ? "dark" : "light"}"><style>body{margin:0;font:16px/1.5 Inter,sans-serif;color:var(--text-normal);background:var(--background-primary);${theme};--interactive-accent:#8a5cf5;--text-on-accent:#fff;--text-error:#e93147}.box{width:800px;padding:28px 32px}${text("styles.css")}</style>${blocks.map(([n]) => `<div class="box" id="${n}"></div>`).join("")}`;

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM }), p = await browser.newPage({ viewport: { width: 900, height: 1000 }, deviceScaleFactor: 2 }), errors = [];
p.on("pageerror", (e) => errors.push(e.message)); p.on("console", (m) => m.type() === "error" && errors.push(m.text()));
await p.route("http://localhost/", (r) => r.fulfill({ contentType: "text/html", body: page }));
await p.goto("http://localhost/");
await p.addScriptTag({ content: text("test/fake-obsidian.js") });
await p.evaluate(([f, js]) => { window.o = fake(f, js); }, [files, text("main.js")]);
for (const [name, block] of blocks) {
  await p.evaluate(([i, b]) => void o.show(i, b), [name, block]);
  await p.locator(`#${name} > button`).click();
  const frame = p.frameLocator(`#${name} > iframe`).frameLocator("iframe");
  await frame.locator("header, form, table, .bars, .applet-error").first().waitFor();
  if (name === "Cards") await frame.getByText("Show answer").click();
  await p.waitForTimeout(500);
  if (await frame.locator(".applet-error").count()) throw new Error(`${name}: ${await frame.locator(".applet-error").innerText()}`);
  if (dark || readme.includes(`gallery/${name.toLowerCase()}.png`)) await p.locator(`#${name}`).screenshot({ path: new URL(`${name.toLowerCase()}.png`, out).pathname });
}
if (!dark) {
  const w = await browser.newPage({ viewport: { width: 1100, height: 1200 }, deviceScaleFactor: 2 });
  await w.goto(new URL("docs/workflows.html", here).href);
  for (const id of ["one-computer", "two-computers"]) await w.locator(`#${id}`).screenshot({ path: new URL(`${id}.png`, out).pathname });
}
await browser.close();
if (errors.length) throw new Error(errors.join("\n"));
console.log(`${blocks.length} drawn`);
