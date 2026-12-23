// The closed page an applet runs in. SECURITY.md explains each line and test/browser.mjs tries to break out.
import frame from "../build/frame.txt";
import type { Modules } from "./compile.ts";
import baseCss from "./frame.css";

// Two frames. If the applet sends its own frame to another address to carry data out, the outer frame's policy refuses it.
const relay = `let first,loaded;const f=document.querySelector("iframe"),go=()=>{if(first&&loaded){f.contentWindow.postMessage(first.data,"*",first.ports);first=null}};f.onload=()=>{loaded=1;go()};onmessage=e=>{if(e.source===parent){first=e;go()}}`;
const SANDBOX = "allow-scripts allow-forms";  // forms: only so that React's onSubmit fires. form-action 'none' stops any real submit

// The page policy does not cover WebRTC, and it can send data out. Every script allowed here removes it before anything else.
const NO_WEBRTC = `for(const n of ["RTCPeerConnection","webkitRTCPeerConnection"])Reflect.deleteProperty(self,n);`;

// The page is parsed as HTML first, which would end a script at these, and change line ends (and so the hash).
const inScript = (js: string) => js.replace(/\r\n?/g, "\n").replace(/<\/script/gi, "<\\/script").replace(/<!--/g, "\\x3c!--");
const inAttribute = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
async function hash(js: string) {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(js)));
  return `'sha256-${btoa(String.fromCharCode(...digest))}'`;
}

/** The applet's modules as one script. It defines functions; frame.tsx calls them. */
const script = (modules: Modules) =>
  `${NO_WEBRTC}window.applet={${Object.entries(modules).map(([name, { code }]) => `${JSON.stringify(name)}:function(require,module,exports){${code}\n}`).join(",\n")}};`;

export async function sandbox(modules: Modules) {
  const scripts = [NO_WEBRTC + frame, script(modules)].map(inScript);
  // Only these exact scripts may run, so no eval, and a frame that the applet adds can start nothing that keeps WebRTC.
  const hashes = await Promise.all([...scripts, relay].map(hash));
  const policy = `default-src 'none'; script-src ${hashes.join(" ")}; style-src 'unsafe-inline'; img-src data:; font-src data:; form-action 'none'; base-uri 'none'`;
  const html = (body: string) => `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${policy}">${body}`;
  const applet = html(`<style>${baseCss}</style><div id="root"></div>${scripts.map((js) => `<script>${js}</script>`).join("")}`);

  const box = createEl("iframe", { cls: "fenced-applet-frame" });
  box.setAttribute("sandbox", SANDBOX);
  box.srcdoc = html(`<style>html,body{margin:0;height:100%;overflow:hidden}iframe{border:0;width:100%;height:100%;display:block}</style><iframe sandbox="${SANDBOX}" srcdoc="${inAttribute(applet)}"></iframe><script>${relay}</script>`);
  return box;
}
/** Every theme variable a stylesheet or script uses. */
export const variablesIn = (source: string) => [...new Set((baseCss + source).match(/--[a-z][\w-]*/g))];
