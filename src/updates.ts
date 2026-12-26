// What a block does when a file it shows was changed by something else: draw again by itself, or show a Reload button.
import type { Plugin } from "obsidian";

type Saved = { auto: boolean; files: Record<string, boolean> };  // files: only those that differ from the default

export class Updates {
  private saved: Saved = { auto: true, files: {} };
  constructor(private plugin: Plugin, private onChange: () => void) {}
  async load() {
    const data = (await this.plugin.loadData()) as Partial<Saved> | null;
    this.saved = { auto: data?.auto !== false, files: { ...data?.files } };
    this.onChange();
  }
  auto = (path: string) => (Object.hasOwn(this.saved.files, path) ? this.saved.files[path] : this.saved.auto);
  paths = () => Object.keys(this.saved.files);
  get byDefault() { return this.saved.auto; }
  /** "default", "auto" or "button" */
  choice = (path: string) => (!Object.hasOwn(this.saved.files, path) ? "default" : this.saved.files[path] ? "auto" : "button");
  setDefault(auto: boolean) { this.saved.auto = auto; return this.save(); }
  choose(path: string, choice: string) { if (choice === "default") delete this.saved.files[path]; else this.saved.files[path] = choice === "auto"; return this.save(); }
  private async save() { await this.plugin.saveData(this.saved); this.onChange(); }
}
