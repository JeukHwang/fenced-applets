import { Notice, Plugin, PluginSettingTab, type Setting, type SettingDefinitionItem } from "obsidian";
import { Approvals } from "./approvals.ts";
import { Copies, Readers, type Copy } from "./files.ts";
import { Updates } from "./updates.ts";
import { AppletView } from "./view.ts";

export default class FencedApplets extends Plugin {
  approvals!: Approvals;
  copies!: Copies;
  updates!: Updates;
  readers!: Readers;
  views = new Set<AppletView>();

  onload() {
    const settings = new Settings(this.app, this);
    this.updates = new Updates(this, () => { settings.update(); for (const view of this.views) view.recheck(); });
    this.approvals = new Approvals(this.app, () => settings.update());
    this.copies = new Copies(this.app, `${this.manifest.dir ?? `${this.app.vault.configDir}/plugins/${this.manifest.id}`}/copies`, (all) => { settings.saved = all; settings.update(); });
    this.readers = new Readers(this.app);
    this.addSettingTab(settings);
    this.registerMarkdownCodeBlockProcessor("applet", (text, el, ctx) => ctx.addChild(new AppletView(el, this, text)));
    void this.updates.load();
    void this.copies.changed();
  }
  onunload() { this.readers.stop(); }
  /** The settings file arrived from another device. */
  onExternalSettingsChange() { void this.updates.load(); }
  redraw(key: string) { for (const view of this.views) if (view.key === key) void view.draw(); }
}

/** Obsidian keeps what getSettingDefinitions() returned until update() is called, so every change to a list calls it. */
class Settings extends PluginSettingTab {
  saved: Copy[] = [];
  constructor(app: FencedApplets["app"], private plugin: FencedApplets) { super(app, plugin); }

  getSettingDefinitions(): SettingDefinitionItem[] {
    const { approvals, copies, updates } = this.plugin;
    const files = [...new Set([...approvals.list().flatMap(([, a]) => a.files.map((f) => f.path)), ...updates.paths()])].sort();
    const button = (text: string, onClick: () => void) => (row: Setting) => { row.addButton((b) => b.setButtonText(text).onClick(onClick)); };
    return [
      {
        type: "group", heading: "When a file changes",
        items: [{ name: "Update applets by themselves", desc: "When something else changes a file that an applet shows. If this is off, the block shows a Reload button instead.", control: { type: "toggle", key: "auto", defaultValue: true } }],
      },
      {
        type: "list", heading: "Updates for one file", emptyState: "Files appear here once you allow an applet to use them.",
        items: files.map((path) => ({
          id: path, name: path,
          control: { type: "dropdown", key: `file:${path}`, defaultValue: "default", options: { default: `Default (${updates.byDefault ? "by itself" : "Reload button"})`, auto: "By itself", button: "Reload button" } },
        })),
      },
      {
        type: "list", heading: "Allowed on this device", emptyState: "Nothing yet.",
        items: approvals.list().map(([key, a]) => ({
          id: key, name: a.component, desc: a.files.map((f) => `${f.path} (${f.access})`).join(", ") || "No files",
          render: button("Revoke", () => { approvals.revoke(key); this.plugin.redraw(key); }),
        })),
      },
      {
        type: "list", heading: "Databases before an applet changed them", emptyState: "Nothing yet. A copy is kept at the first change in each hour, five for each file.",
        items: this.saved.map((c) => ({
          id: c.file, name: c.path, desc: new Date(c.at.replace(/T(\d\d)-(\d\d)-/, "T$1:$2:")).toLocaleString(),
          render: button("Restore", () => { copies.restore(c).then(() => new Notice(`Restored ${c.path}`), (e: Error) => new Notice(e.message)); }),
        })),
      },
    ];
  }
  getControlValue(key: string) { return key === "auto" ? this.plugin.updates.byDefault : this.plugin.updates.choice(key.slice("file:".length)); }
  setControlValue(key: string, value: unknown) { return key === "auto" ? this.plugin.updates.setDefault(value === true) : this.plugin.updates.choose(key.slice("file:".length), String(value)); }
}
