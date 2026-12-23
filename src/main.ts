import { Notice, Plugin, PluginSettingTab, Setting } from "obsidian";
import { Approvals } from "./approvals.ts";
import { Copies } from "./files.ts";
import { AppletView } from "./view.ts";

export default class FencedApplets extends Plugin {
  approvals!: Approvals;
  copies!: Copies;
  views = new Set<AppletView>();

  onload() {
    this.approvals = new Approvals(this.app);
    this.copies = new Copies(this.app, `${this.manifest.dir ?? `${this.app.vault.configDir}/plugins/${this.manifest.id}`}/copies`);
    this.registerMarkdownCodeBlockProcessor("applet", (text, el, ctx) => ctx.addChild(new AppletView(el, this, text)));
    this.addSettingTab(new Settings(this.app, this));
  }
  redraw(key: string) { for (const view of this.views) if (view.key === key) void view.draw(); }
}

class Settings extends PluginSettingTab {
  constructor(app: FencedApplets["app"], private plugin: FencedApplets) { super(app, plugin); }

  display() { void this.fill(); }
  private async fill() {
    const { approvals, copies } = this.plugin, saved = await copies.list(), el = this.containerEl;
    el.empty();
    new Setting(el).setName("Allowed on this device").setHeading();
    for (const [key, a] of approvals.list())
      new Setting(el).setName(a.component).setDesc(a.files.map((f) => `${f.path} (${f.access})`).join(", ") || "No files")
        .addButton((b) => b.setButtonText("Revoke").onClick(() => { approvals.revoke(key); this.plugin.redraw(key); this.display(); }));
    if (!approvals.list().length) new Setting(el).setDesc("Nothing yet.");

    new Setting(el).setName("Databases before an applet changed them").setDesc("A copy is kept at the first change in each hour, five for each file.").setHeading();
    for (const c of saved)
      new Setting(el).setName(c.path).setDesc(new Date(c.at.replace(/T(\d\d)-(\d\d)-/, "T$1:$2:")).toLocaleString())
        .addButton((b) => b.setButtonText("Restore").onClick(async () => {
          try { await copies.restore(c.path, c.file); new Notice(`Restored ${c.path}`); } catch (e) { new Notice((e as Error).message); }
          this.display();
        }));
    if (!saved.length) new Setting(el).setDesc("Nothing yet.");
  }
}
