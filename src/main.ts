import { Notice, Plugin, PluginSettingTab, type Setting, type SettingDefinitionItem } from "obsidian";
import { Approvals } from "./approvals.ts";
import { Copies, type Copy } from "./files.ts";
import { AppletView } from "./view.ts";

export default class FencedApplets extends Plugin {
  approvals!: Approvals;
  copies!: Copies;
  views = new Set<AppletView>();

  onload() {
    const settings = new Settings(this.app, this);
    this.approvals = new Approvals(this.app, () => settings.update());
    this.copies = new Copies(this.app, `${this.manifest.dir ?? `${this.app.vault.configDir}/plugins/${this.manifest.id}`}/copies`, (all) => { settings.saved = all; settings.update(); });
    this.addSettingTab(settings);
    this.registerMarkdownCodeBlockProcessor("applet", (text, el, ctx) => ctx.addChild(new AppletView(el, this, text)));
    void this.copies.changed();
  }
  redraw(key: string) { for (const view of this.views) if (view.key === key) void view.draw(); }
}

/** Obsidian keeps what getSettingDefinitions() returned until update() is called, so every change to a list calls it. */
class Settings extends PluginSettingTab {
  saved: Copy[] = [];
  constructor(app: FencedApplets["app"], private plugin: FencedApplets) { super(app, plugin); }

  getSettingDefinitions(): SettingDefinitionItem[] {
    const { approvals, copies } = this.plugin;
    const button = (text: string, onClick: () => void) => (row: Setting) => { row.addButton((b) => b.setButtonText(text).onClick(onClick)); };
    return [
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
}
