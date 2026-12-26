# Purpose
Show any SQLite query as a table and search it. It changes nothing.

# Manifest
```json
{
  "files": { "db": { "type": "sqlite", "access": "read" } },
  "options": { "sql": "text" }
}
```

```ts
export default async ({ db }, { sql }) => ({ rows: await db.query(sql) });
```

# Code
```tsx
import { useState } from "react";

export default function Table({ rows }) {
  const [find, setFind] = useState("");
  const shown = rows.filter((row) => Object.values(row).some((v) => String(v ?? "").toLowerCase().includes(find.toLowerCase())));
  return (
    <>
      <p><input type="search" placeholder="Search" value={find} onChange={(e) => setFind(e.target.value)} /> <small>{shown.length} rows</small></p>
      <table>
        <thead><tr>{Object.keys(rows[0] ?? {}).map((name) => <th key={name}>{name}</th>)}</tr></thead>
        <tbody>{shown.map((row, i) => <tr key={i}>{Object.values(row).map((v, j) => <td key={j}>{String(v ?? "")}</td>)}</tr>)}</tbody>
      </table>
    </>
  );
}
```
