// The closed page an applet runs in. SECURITY.md explains each line and test/browser.mjs tries to break out.
import frame from "../build/frame.txt";
import baseCss from "./frame.css";

// Two frames. If the applet sends its own frame to another address to carry data out, the outer frame's policy refuses it.
const relay = `let first,loaded;const f=document.querySelector("iframe"),go=()=>{if(first&&loaded){f.contentWindow.postMessage(first.data,"*",first.ports);first=null}};f.onload=()=>{loaded=1;go()};onmessage=e=>{if(e.source===parent){first=e;go()}}`;
const SANDBOX = "allow-scripts allow-forms";  // forms: only so that React's onSubmit fires. form-action 'none' stops any real submit

const inScript = (js: string) => js.replace(/<\/script/gi, "<\\/script").replace(/<!--/g, "<\\!--");
const inAttribute = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
async function hash(js: string) {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(js)));
  return `'sha256-${btoa(String.fromCharCode(...digest))}'`;
}

let page: Promise<string> | null = null;
async function make() {
  const inner = inScript(frame);
  // Only these two scripts may start a page. A frame that the applet adds can therefore run nothing but frame.tsx, which removes WebRTC first.
  const policy = `default-src 'none'; script-src ${await hash(inner)} ${await hash(relay)} 'unsafe-eval'; style-src 'unsafe-inline'; img-src data:; font-src data:; form-action 'none'; base-uri 'none'`;
  const html = (body: string) => `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${policy}">${body}`;
  const applet = html(`<style>${baseCss}</style><div id="root"></div><script>${inner}</script>`);
  return html(`<style>html,body{margin:0;height:100%;overflow:hidden}iframe{border:0;width:100%;height:100%;display:block}</style><iframe sandbox="${SANDBOX}" srcdoc="${inAttribute(applet)}"></iframe><script>${relay}</script>`);
}

export async function sandbox() {
  const box = document.createElement("iframe");
  box.className = "fenced-applet-frame";
  box.setAttribute("sandbox", SANDBOX);
  box.srcdoc = await (page ??= make());
  return box;
}
/** Every theme variable a stylesheet or script uses. */
export const variablesIn = (source: string) => [...new Set((baseCss + source).match(/--[a-z][\w-]*/g))];
