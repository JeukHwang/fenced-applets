# Security

## What is trusted

You trust this plugin: Obsidian gives every plugin full access. You do not have to trust an applet. The plugin treats all of an applet's note as hostile, including the function under `# Manifest`, which runs inside the sandbox like the rest of the code.

## How it holds

1. **A closed page.** An applet runs in a sandboxed frame inside another sandboxed frame, without `allow-same-origin`. It has no access to Obsidian, Node, storage or other frames.
2. **A strict page policy.** `default-src 'none'`. If the applet sends its own frame to another address, the outer frame's policy refuses it. Only the exact scripts of this page may run, by hash: this plugin's and the code you allowed. There is no `eval`, and nothing the applet makes up later can run. React's own script loading is taken out in `build.mjs`.
3. **No WebRTC.** The page policy does not cover it, so every allowed script removes it first. Because of the hash rule, a new frame does not bring it back.
4. **One door.** The applet has no file handle. It sends requests over a private channel, and `judge()` in `src/note.ts` checks each one against the manifest.
5. **Read-only twice.** A query runs on a copy in a worker, with `query_only` on, and nothing goes from there to the file. `ATTACH` and `VACUUM INTO` reach only that worker's memory. Blocks that show the same database share the copy, so it is kept only after a plain `SELECT` that went well: after anything else, such as a `PRAGMA`, it is thrown away, and one applet cannot change what another one sees. Writes have a worker of their own.
6. **A yes is exact.** It covers this code, this manifest, these files, and for an applet that can write, these options. It is kept in this device's local storage, so it does not arrive with a synced vault. The note can only ask. Revoke it in the settings.

`allow-forms` is on because React's `onSubmit` needs it. `form-action 'none'` stops real submits.

`test/browser.mjs` runs an applet that tries all of this in Chromium, with local listeners that would see a leak.

## What it does not stop

- **Damage to a file you let it change.** Copies are kept for databases, not for notes.
- **Code in a note it may write.** If another plugin runs code from notes (Dataview JS, Templater), an applet that can write a note can leave code there for it. Give write access to a note only to an applet you would trust with that.
- **An endless loop.** It freezes Obsidian. SQL is the exception: it is stopped after 10 seconds.
- **Fooling you.** An applet can draw anything inside its own box. Never type a password into one.
- **Host names, maybe.** A browser may look up or connect to a host before it asks the page policy. In full Chrome (not in the headless build the test uses) an applet that tried to open another address was refused and sent nothing, but the empty connection to that host was made. A host name can carry a few letters out. In Obsidian 1.16.2 on Linux, `test/e2e.mjs` did not see that connection when an applet set `location`. Other ways, other systems, and what `preconnect` and `dns-prefetch` links do, are not known.
- **Bugs in Chromium's sandbox.** Keep Obsidian up to date.

These checks ran in Chromium with a stand-in for Obsidian. `test/e2e.mjs` repeats a few of them in the real app. None ran on a phone.

## Report a problem

Open an issue that says there is one, without the details, and ask for a private way to send them.
