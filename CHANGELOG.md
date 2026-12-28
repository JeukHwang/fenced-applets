# Changes

What is new for people who use the plugin. The release workflow copies the part for a version into its GitHub release.

## 0.1.8

**Faster**
- A press shows its result at once, instead of after a tenth of a second. That holds after a rest too: while an applet that can write is on screen, SQLite is kept ready for it.
- A block opens without a fixed wait.
- One change draws each block once. It could be drawn two or three times.

**Fixed**
- Changing only the words around an applet's code no longer starts its blocks anew, so what was typed in them stays.
- A block with an error tries again only when a file it needs is changed, added or renamed, not at every edit in the vault.

## 0.1.7

**Faster, with less memory**
- Blocks that show the same database share one copy of it, and it is read again only when the file changed. Ten blocks on a 100 MB database open in a fraction of a second instead of seconds, with a fraction of the memory.
- A database that is not in use for 30 seconds is let go.
- A slow query holds up the other blocks for a second at most.

## 0.1.6

**Fixed**
- A block that filled in while it was scrolled out of sight could stay a few pixels high.
- A new database, or one restored in the settings, can be in a folder that does not exist yet. The folder is made.
- An ordinary note with the same name as an applet no longer hides the applet.

**Errors in place of wrong results.** An applet that seemed to work before may show one of these now. The message says how to change the query.
- Two columns with the same name (`SELECT a.*, b.*` can do this). One of them was silently lost.
- A column whose name is a whole number, such as `"2024"`. The order of the columns changed.
- A whole number above 2^53. It was rounded, so a change could miss its row or reach another one.

**Examples**
- Trend and Scatter have room for large numbers, and Trend and Bars draw negative ones.
- Heatmap adds up several rows for one day. Stock, Timeline, Bars, Grid and Flow handle missing or wrong values, or say what is wrong.
- Board says how many cards are in stages it does not show.
- If you copied one of these into your vault, copy it again to get the changes.

## 0.1.5

**Fixed**
- Two blocks that made the same new database at once ended in an error.
- A picture could keep a scroll bar beside it.

**New**
- Example: Contacts, to add, search, change and delete.

## 0.1.4

**Fixed**
- A block came back empty after it was scrolled away.

**New**
- Applets draw again when their file changes. Or turn that off in the settings, for all files or for one, and get a Reload button.
- Nine new examples, in a vault that opens as it is: `example/vault`.
- Releases are built and attested by GitHub Actions.

## 0.1.3

The first release: small React apps in your notes, in a closed sandbox, over the SQLite files and notes you allow. Needs Obsidian 1.13 or later.
