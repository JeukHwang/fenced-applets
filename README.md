# Fenced Applets

**Small apps inside your Obsidian notes, made by asking for them.** A board for your clients, a chart of your savings, flashcards from your lecture notes. They draw from files in your vault, and what you change in them is saved there.

![One note in Obsidian, twice. On the left its source: a block of four lines that names a component and a database. On the right the same note in reading view: a list of contacts to search, add to, edit and delete from. If the component's manifest says "access": "read", it can change nothing](docs/gallery/compare.png)

It can draw, too:

![Savings over four years, drawn as bands that flow from column to column](docs/gallery/flow.png)

## Ask an agent to make one

Send this to an AI agent that can work with files on your computer (Claude Code, Codex, Cursor and so on). You do not need an idea yet:

```text
Clone https://github.com/JeukHwang/fenced-applets and follow its AGENTS.md
to make me an applet in my Obsidian vault. Find the vault yourself,
and ask me if you can't find it or there is more than one.

Help me choose what to make. First ask me if you may look at our earlier
sessions. If I say yes, suggest three applets that fit what I do.
If I say no, explain what applets can do and ask what I need.
Build nothing until I choose.
```

Once you choose, it sets up the plugin, makes the app and tells you which note to open. You turn the plugin on once, and press **Allow** when the app asks for its files.

- **Already know what you want?** Replace the last paragraph with it: "I want: …". [What to ask for](#what-to-ask-for) has examples.
- **Your earlier sessions are yours.** The agent should read them only after you say yes. Not every agent can, and then it explains what is possible instead.
- **Not quite right?** Say so: "sort by date", "the names are cut off". If you see a red message, paste it.

## What you get

- **Made for you.** Not a template to fill in: your columns, your words, your sums. Ask for a change and it changes.
- **Next to your writing.** The app sits in the note where you need it, in your theme.
- **Yours.** Your data stays in ordinary files in your vault. No account, no server, and it works offline.
- **Up to date.** When something else changes the data (a script, an agent, a sync), the app draws again by itself. Prefer to decide when? Turn that off in the settings, for all files or for one, and you get a Reload button.
- **It asks first.** Each app lists the files it wants. It gets those and no others.

## Gallery

| | |
|---|---|
| **[Timeline](example/vault/applets/Timeline.md)**: events, building work, a thesis<br>![A festival plan as bars on a calendar](docs/gallery/timeline.png) | **[Board](example/vault/applets/Board.md)**: clients, job applications, articles<br>![Client cards in four columns](docs/gallery/board.png) |
| **[Trend](example/vault/applets/Trend.md)**: marketing, training, sleep<br>![Three lines and a goal](docs/gallery/trend.png) | **[Scatter](example/vault/applets/Scatter.md)**: lab results, price and sales<br>![Two groups of points, each with a fitted line](docs/gallery/scatter.png) |
| **[Grid](example/vault/applets/Grid.md)**: busy hours, grades, returning customers<br>![Guests by weekday and hour, darker where busier](docs/gallery/grid.png) | **[Stock](example/vault/applets/Stock.md)**: kitchens, shops, labs<br>![What is left, with a mark where to order](docs/gallery/stock.png) |
| **[Cards](example/vault/applets/Cards.md)**: languages, medicine, law<br>![A flashcard with four answers](docs/gallery/cards.png) | **[Heatmap](example/vault/applets/Heatmap.md)**: writing, practice, habits<br>![A year of days, darker where more was written](docs/gallery/heatmap.png) |

The savings near the top are [Flow](example/vault/applets/Flow.md), and the contacts above them are [Contacts](example/vault/applets/Contacts.md). There is also a plain [Table](example/vault/applets/Table.md), [Bars](example/vault/applets/Bars.md), and [a list of things to do](example/vault/applets). All the data is made up, and the pictures were taken in the plugin's test page. Only the one at the top was taken in Obsidian.

**See them live:** [download this repository](https://github.com/JeukHwang/fenced-applets/archive/refs/heads/main.zip), unzip it, and in Obsidian choose **Open folder as vault** → `example/vault`. Trust the vault when Obsidian asks (the plugin is inside), then press **Allow** on any block. Your own vault is not touched.

## Two ways to use it

**On one computer.** Your files, Obsidian and the agent are in the same place. This is all most people need.

![One computer: ask, the agent writes the applet, you allow it, and it is in your note](docs/gallery/one-computer.png)

**On two computers.** One collects data all day: a home server, an office machine, a script on a timer. The other shows it in Obsidian, through a folder that both share.

![Two computers: one saves data to a synced folder, the other draws it in Obsidian and keeps up](docs/gallery/two-computers.png)

**With Obsidian Sync, turn on "Sync all other types"** in Settings → Sync, on each device. It is off at first, and SQLite files are not synced without it. Your plan also limits the size of a file.

With two, let only one of them write to a database. Sync programs copy whole files, so two changes at once can cost you one. If you want to change things in the applet as well, ask the agent to keep those in a file of their own.

## What to ask for

Name the data, what you want to see first, and what you want to be able to change.

| You are | Say |
|---|---|
| Freelancer | "Use Board for `data/clients.csv`. Stages: Lead, Talking, Proposal, Won. Show the total of each column." |
| Teacher | "From `grades.csv`, use Grid: students down, assignments across. Under it, list who is missing two or more." |
| Student | "Read my notes in `Anatomy/` and make 40 cards for Cards. Ask me about the ones I miss again the same day." |
| Researcher | "Use Scatter for `trial.sqlite`: dose against response, one colour for each group. Let me leave out a point by clicking it." |
| Project manager | "Use Timeline for `plan.csv`. Colour by team, and let me set how much of a task is done." |
| Shop or café owner | "Use Stock for these 30 items. Add a button that shows the order as text I can copy, one part for each supplier." |
| Marketer | "Use Trend for the visits in `stats.csv`, by channel, with a goal of 6,000 a month." |
| Writer | "A Heatmap of the words I wrote each day, from `log.sqlite`, with a field to add today's count." |
| Coach or athlete | "Trend of weekly distance with a goal line, and under it a form to log a session." |
| Household | "Use Flow to show how our savings are split each January, and let me edit the amounts below it." |
| Event planner | "A seating plan: 12 round tables, and guests from `guests.csv` I can drag to a seat. Mark who has an allergy." |
| Developer | "Table of `incidents.sqlite` with a filter by service, and the count for each week as bars above it." |

## Before you press Allow

An app runs in a closed box: it cannot reach the internet, Obsidian, or a file that is not on its list. The box is not perfect, and it has had no outside security review. What can still go wrong:

- **It can spoil a file you let it change.** The plugin keeps copies of a database before changes, one an hour, the last five (restore them in its settings). It keeps none of notes: use Obsidian's File recovery. For anything you cannot lose, have your own backup.
- **It can freeze Obsidian** if its code never ends. Restart, and that app stays closed until you open it.
- **It can lie to you.** An app can draw anything inside its box. Never type a password into one.
- **It might leak a few letters.** In some browsers a blocked app can still make a computer look up a host name. A test in Obsidian 1.16 did not see it happen, but not every way was tried. Keep secrets out of files you give to an app you do not trust.
- **It can leave code in a note it may change.** If you use a plugin that runs code from notes (Dataview JS, Templater), give write access to notes only to apps you trust.
- **The agent is not in the box.** It can read and change whatever you let it on your computer, and what it reads may go to the company that runs it.

So: take apps from people you trust, or have your agent write them, and look at the list of files before you press Allow. The details are in [`SECURITY.md`](SECURITY.md).

## What it is not

- **Not a way to get online.** No live prices, no sync with other services, no web pages.
- **Not a full Obsidian plugin.** An app cannot add commands, change other notes on its own, or talk to other plugins.
- **Not for a whole folder of notes.** An app sees the files you name, one by one. To list and sort notes, use Obsidian's own Bases.
- **Not a reader of CSV or spreadsheets.** An app reads SQLite and notes. When you name a CSV, the agent copies it into an SQLite file once. After that the app uses the SQLite file, and changes to the CSV do not show unless you ask for it to be copied again.
- **Not for a database that another program keeps open.** While a `-wal` or `-journal` file with something in it sits beside the database, the app cannot open it, or keeps showing what it had.
- **Not able to use npm packages.** React and plain SVG only, so no ready-made chart or map library.
- **Not for big data.** A few megabytes is fine, 50 MB is slow.
- **Not tried on a phone yet.** It needs Obsidian 1.13 or later. On a computer, there is a test that uses the real Obsidian app (`npm run e2e`).

## Other plugins you might look at

Not mine, and I have no connection to the people who make them. I cannot answer for them, and I have not tested them together with this one. They are here only because they do things this plugin leaves out. Any community plugin gets full access to your vault, so read its page and its review before you install it.

| If you want to | You could look at |
|---|---|
| List, filter and sort your **notes** | **Bases**, built into Obsidian. If that is enough, you need no applet. |
| Have small **apps without any code** | [Gizmo](https://community.obsidian.md/plugins/gizmo). It makes them from a note's properties, and comes with ready-made ones. |
| Let one app work on **many notes or a folder** | [HTML Playground](https://community.obsidian.md/plugins/html-playground). The closest to this plugin: apps in HTML and JavaScript, also in a closed box, with a log of what they wrote and undo. Its page says nothing of SQLite. |
| See **SQLite** data as a dashboard, also on a phone, and change nothing | [ReadOut](https://community.obsidian.md/plugins/readout) |
| Look inside an **SQLite** file, to see what an agent put there | [SQL Viewer](https://community.obsidian.md/plugins/sql-viewer), or [SQLite Explorer](https://community.obsidian.md/plugins/sqlite-explorer) (desktop only). Both say they never change the database. |
| Query a **CSV** file or your notes with SQL | [SQLSeal](https://community.obsidian.md/plugins/sqlseal). It can change notes in some cases, and Obsidian's review of it says "Caution" (December 2026). |
| Keep queries you already have in **Dataview** | [Dataview](https://community.obsidian.md/plugins/dataview). It has had no stable release for a long time, so for something new, look at Bases first. If you use its JavaScript queries, see [Before you press Allow](#before-you-press-allow). |

For example: Bases for the list of client notes, and an applet under it for the picture that a list cannot give.

## Without an agent

Put `main.js`, `manifest.json` and `styles.css` in the folder `.obsidian/plugins/fenced-applets/` of your vault, restart Obsidian, and turn on **Fenced Applets** in Settings → Community plugins. Then copy a note from [`example/vault/applets/`](example/vault/applets) and its block from [`Gallery.md`](example/vault/Gallery.md).

How an app is written: [`docs/for-agents.md`](docs/for-agents.md). How this plugin is built: [`AGENTS.md`](AGENTS.md#changing-the-plugin). Both are for people too.
