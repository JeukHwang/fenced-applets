// Enough of Obsidian, inside a page, to run main.js. Paths are kept decomposed (NFD), as macOS may do.
window.fake = (files, code) => {
  const disk = new Map(), listeners = [], store = {}, folders = new Set();
  const put = (path, data) => { const k = path.normalize("NFD"), f = disk.get(k) ?? { path: k, extension: k.split(".").pop(), get stat() { return { mtime: this.mtime, size: size(this.data) }; } }; f.data = data; f.mtime = Date.now() + Math.random(); disk.set(k, f); return f; };
  const get = (path) => disk.get(path.normalize("NFD")), change = (f, data) => { put(f.path, data); emit("modify", f); };
  const emit = (name, f) => listeners.filter((l) => l.name === name).forEach((l) => l.fn(f));
  const size = (d) => (typeof d === "string" ? d.length : d.byteLength), visible = (f) => !f.path.startsWith(".") && !/-(wal|journal)$/.test(f.path);
  for (const [path, x] of Object.entries(files)) put(path, typeof x === "string" ? x : Uint8Array.from(x).buffer);
  const value = (v) => { try { return JSON.parse(v); } catch { return v; } };
  const parseYaml = (t) => { const o = {}; for (const l of t.split("\n")) if (l.trim()) o[l.slice(0, l.indexOf(":"))] = value(l.slice(l.indexOf(":") + 1).trim()); return Object.keys(o).length ? o : null; };
  const app = {
    vault: {
      configDir: ".obsidian", getFileByPath: (p) => { const f = disk.get(p); return f && visible(f) ? f : null; },
      cachedRead: async (f) => f.data, readBinary: async (f) => f.data.slice(0), modifyBinary: async (f, b) => change(f, b), createFolder: async (p) => app.vault.adapter.mkdir(p), createBinary: async (p, b) => { const dir = p.split("/").slice(0, -1).join("/"); if (dir && !(await app.vault.adapter.exists(dir))) throw new Error(`ENOENT: no such file or directory, open '${p}'`); await new Promise((r) => setTimeout(r, 30)); if (get(p)) throw new Error("File already exists."); emit("create", put(p, b)); },
      process: async (f, fn) => change(f, fn(f.data)), on: (name, fn) => { const l = { name, fn }; listeners.push(l); return l; }, offref: (l) => listeners.splice(listeners.indexOf(l), 1),
      adapter: {
        stat: async (p) => { const f = get(p); return f ? { mtime: f.mtime, size: size(f.data) } : null; }, mkdir: async (p) => void p.split("/").reduce((a, x) => { const d = a ? `${a}/${x}` : x; folders.add(d.normalize("NFD")); return d; }, ""),
        exists: async (p) => folders.has(p.normalize("NFD")) || [...disk.keys()].some((k) => k === p.normalize("NFD") || k.startsWith(p.normalize("NFD") + "/")), writeBinary: async (p, b) => void put(p, b), readBinary: async (p) => get(p).data.slice(0), remove: async (p) => void disk.delete(p.normalize("NFD")),
        list: async (p) => { const at = p.normalize("NFD") + "/", child = (x) => x.startsWith(at) && !x.slice(at.length).includes("/"); return { files: [...disk.keys()].filter(child), folders: [...folders].filter(child) }; },
      },
    },
    metadataCache: {
      getFirstLinkpathDest: (link) => { const end = "/" + link.normalize("NFD").toLowerCase(), all = [...disk.values()].filter((f) => visible(f) && ("/" + f.path).toLowerCase().endsWith(end)); return all.find((f) => "/" + f.path.toLowerCase() === end) ?? all[0] ?? null; },
      uniqueFileLookup: { get: (name) => [...disk.values()].filter((f) => visible(f) && f.path.split("/").pop().toLowerCase() === name.normalize("NFD")) },
    },
    workspace: { on: () => 0, offref() {} },
    fileManager: { processFrontMatter: async (f, fn) => { const m = /^---\n([\s\S]*?)\n---\n/.exec(f.data), o = parseYaml(m[1]); fn(o); change(f, `---\n${Object.entries(o).map(([k, v]) => `${k}: ${v}`).join("\n")}\n---\n${f.data.slice(m[0].length)}`); } },
    loadLocalStorage: (k) => (store[k] ? JSON.parse(store[k]) : null), saveLocalStorage: (k, v) => { store[k] = JSON.stringify(v); },
  };
  Object.assign(HTMLElement.prototype, { empty() { this.replaceChildren(); }, createEl(tag, o = {}) { const e = document.createElement(tag); if (o.text) e.textContent = o.text; if (o.cls) e.className = o.cls; this.append(e); return e; } });
  HTMLElement.prototype.createSpan = function (o) { return this.createEl("span", o); };
  window.createDiv = (o) => window.createEl("div", o);
  window.createEl = (tag, o = {}) => document.createElement("div").createEl(tag, o);
  class Component { undo = []; register(fn) { this.undo.push(fn); } registerEvent(l) { this.undo.push(() => app.vault.offref(l)); } unload() { this.undo.splice(0).forEach((f) => f()); this.onunload?.(); } }
  class MarkdownRenderChild extends Component { constructor(el) { super(); this.containerEl = el; } }
  class Plugin extends Component { constructor() { super(); this.app = app; this.manifest = { id: "fenced-applets" }; } loadData = async () => (store.data ? JSON.parse(store.data) : null); saveData = async (d) => void (store.data = JSON.stringify(d)); registerMarkdownCodeBlockProcessor(name, fn) { this.fence = name; this.block = fn; } addSettingTab(t) { this.tab = t; t.update(); } }
  class PluginSettingTab {  // like Obsidian 1.13: the definitions are read again only on update()
    constructor() { this.containerEl = document.createElement("div"); }
    control(el, { name, control: { type, key, options } }) {
      const e = el.createEl(type === "toggle" ? "input" : "select"), value = this.getControlValue(key); e.setAttribute("aria-label", name);
      if (type === "toggle") { e.type = "checkbox"; e.checked = value; } else { for (const [k, text] of Object.entries(options)) e.createEl("option", { text }).value = k; e.value = value; }
      e.onchange = () => void this.setControlValue(key, type === "toggle" ? e.checked : e.value);
    }
    update() { this.containerEl.replaceChildren(); for (const g of this.getSettingDefinitions()) { this.containerEl.createEl("h3", { text: g.heading }); if (!g.items.length) this.containerEl.createEl("p", { text: g.emptyState }); for (const i of g.items) { const row = new Setting(this.containerEl).setName(i.name).setDesc(i.desc ?? ""); if (i.render) i.render(row); else this.control(row.el, i); } } }
  }
  class Setting {
    constructor(el) { this.el = el.createEl("div"); } setName(t) { this.el.createEl("b", { text: t }); return this; } setDesc(t) { this.el.createEl("span", { text: " " + t }); return this; } setHeading() { return this; }
    addButton(fn) { const b = this.el.createEl("button"), api = { setButtonText: (t) => ((b.textContent = t), api), onClick: (f) => ((b.onclick = f), api) }; fn(api); return this; }
  }
  const module = { exports: {} };
  new Function("module", "exports", "require", code)(module, module.exports, () => ({ MarkdownRenderChild, Plugin, PluginSettingTab, Setting, Notice: class {}, parseYaml }));
  const open = () => { const p = new module.exports.default(); p.onload(); return p; };
  let plugin = open();
  const shown = {};
  return {
    store, disk, plugin: () => plugin, restart: () => (plugin = open()), read: (p) => get(p)?.data, write: (p, d) => change(get(p), d), put, create: (p, d) => emit("create", put(p, d)), drop: (p) => { const f = get(p); disk.delete(p.normalize("NFD")); if (f) emit("delete", f); },
    show: (id, text) => { shown[id]?.unload(); let child; const el = document.getElementById(id); el.replaceChildren(); plugin.block(text, el, { addChild: (c) => (child = c) }); shown[id] = child; child.onload(); },
  };
};
