---
title: Gallery
---
Each picture below is a small app that lives in one note of the `applets` folder. Press **Allow** on a block to start it. It first lists the files the app may touch.

- **Nothing but a line of text?** The plugin is off. Open Settings → Community plugins, turn them on, then turn on **Fenced Applets**. It needs Obsidian 1.13 or later.
- **Change things.** Drag a card, tick a box, press + or -. It is all made-up data in `data/demo.sqlite`.
- **Make your own.** Open a note in `applets` to see how it is written, or ask an AI agent: [how to ask](https://github.com/JeukHwang/fenced-applets#ask-an-agent-to-make-one).

## Money over the years
```applet
component: Flow
db: data/demo.sqlite
title: Where the savings go
sql: SELECT step, name, value FROM money ORDER BY id
unit: " €"
```

## A year of writing
```applet
component: Heatmap
db: data/demo.sqlite
title: Words written
sql: SELECT day, words FROM writing
unit: " words"
```

## A plan with a date
```applet
component: Timeline
db: data/demo.sqlite
title: Harbour food festival
sql: SELECT name, team, start, finish, done FROM task ORDER BY start, id
today: "2026-04-22"
```

## Clients on their way
```applet
component: Board
db: data/demo.sqlite
title: Studio pipeline
stages: Lead, Talking, Proposal, Won
unit: " €"
```

## Cards to learn
```applet
component: Cards
db: data/demo.sqlite
title: Bones of the hand
```

## Two measurements
```applet
component: Scatter
db: data/demo.sqlite
title: Basil under grow lights
sql: SELECT light, growth, kind FROM trial
x: Hours of light a day
y: Growth in cm
```

## What to order
```applet
component: Stock
db: data/demo.sqlite
title: Café store room
```

## Lines and a goal
```applet
component: Trend
db: data/demo.sqlite
title: Visits by channel
sql: SELECT month, search AS Search, newsletter AS Newsletter, social AS Social FROM visit ORDER BY id
goal: 6000
```

## Busy hours
```applet
component: Grid
db: data/demo.sqlite
title: Guests by hour
sql: SELECT day, hour, guests FROM hour ORDER BY id
```

## A list to add to and change
```applet
component: Contacts
db: data/demo.sqlite
title: People to call
```

## A to-do list
```applet
component: Todo
note: This week.md
db: data/todo.sqlite
```

## Plain bars
```applet
component: Bars
db: data/demo.sqlite
sql: SELECT stage, sum(value) FROM deal GROUP BY stage ORDER BY 2 DESC
unit: " €"
```

## Any query as a table
```applet
component: Table
db: data/demo.sqlite
sql: SELECT title, note, value, stage FROM deal ORDER BY title
```
