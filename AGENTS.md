# For AI agents

**The user wants something to see or use in Obsidian** (a chart, a tracker, a board): this is the usual case. You are making an applet, not changing this plugin. Follow [`docs/for-agents.md`](docs/for-agents.md), start from the closest note in [`example/vault/applets/`](example/vault/applets), and write into the user's vault, not into this repository. Talk to the user about what they will see, not about manifests and SQL.

**The user wants to change the plugin itself:** the rest of this page.

## Changing the plugin

Read [`SECURITY.md`](SECURITY.md) before you touch the sandbox, and do not loosen it to make one applet work.

`npm install`, then `npm run check`, `npm run lint`, `npm run build` and `npm test` (once: `npx playwright install chromium`). `main.js` is committed, so build before a commit. `npm run shots` draws the gallery again, and `npm run compare` the picture at the top of the README, in the real Obsidian.

To release, write what changed for users in `CHANGELOG.md` under `## <version>` (the release page shows it, and the release stops without it), raise the version in `manifest.json` and `package.json`, build, commit, and push a tag that is exactly the version (`0.1.4`). GitHub Actions builds it again, checks that it matches the committed `main.js`, attests the files and publishes the release.

| File | Does |
|---|---|
| `src/note.ts` | The note format, and `judge()`: may this applet do this? |
| `src/compile.ts` | Turns a note, and the notes it imports, into JavaScript. |
| `src/approvals.ts` | What you said yes to, on this device. |
| `src/view.ts` | One block on screen: asks, opens the sandbox, answers its requests. |
| `src/sandbox.ts`, `src/frame.tsx` | The closed page, and what runs in it. |
| `src/updates.ts` | The setting: draw again by itself, or a Reload button. For all files, or one. |
| `src/files.ts`, `src/sql.worker.ts` | Reads and writes the vault. SQLite runs in a worker. |
| `docs/for-agents.md` | The format, for an agent that writes an applet. |
| `example/vault/` | A vault to open as it is. `npm run build` puts the plugin in it. |
| `docs/demo.mjs`, `docs/shots.mjs` | Make the gallery's data and its pictures. |
| `docs/compare.mjs`, `docs/compare.html` | Make the picture at the top of the README. |

- Obsidian's directory scans each release. Do not bring back what it flags: an element made with `createElement("script")` (`build.mjs` takes React's out, and stops if React changes), or listing the whole vault with `getFiles`.
- Obsidian takes a block out of the page when it is scrolled away and puts the same one back, which loads the frame again. `connect()` in `src/view.ts` starts anew on every load.
- `npm test` uses a stand-in for Obsidian (`test/fake-obsidian.js`). `npm run e2e` uses the real app: run it before a release. See below.

## End-to-end tests

`npm run e2e` opens a copy of `example/vault` in the real Obsidian, trusts it, presses Allow, and checks the files on disk: every gallery block, create, read, update and delete, a restart, changes by another program, the settings, scrolling, live preview, errors and the sandbox.

- **Needs** Obsidian 1.13 or later. It looks in the usual place. Otherwise set `OBSIDIAN` to the program (on a Mac: `/Applications/Obsidian.app/Contents/MacOS/Obsidian`).
- **Which version runs:** a fresh settings folder has no downloaded updates, so it is the version of the installed app itself. The first line of the output says which. If it is old, install Obsidian again from its site.
- **It does not touch** the user's vaults or settings, and can run while their Obsidian is open. It opens a window, so on a Mac someone must be logged in. On Linux without a screen, use `xvfb-run -a npm run e2e`.
- **Some tests only:** `npm run e2e -- crud settings`. **Leave the window open:** `-- --keep`.
- **Result:** exit code 0 if all passed, 1 if a test failed, 2 if Obsidian was not found. `test/out/e2e/report.json` and `report.md` have the details, with a picture for each test. The vault that was used stays in `test/out/e2e/vault`.
- **A new test** is one `test("area: what", async () => { … })` in `test/e2e.mjs`. Look at the file on disk as well as at the screen.
