// Makes example/vault/data/demo.sqlite: made-up data, the same every time. `node docs/demo.mjs`
import fs from "node:fs";
import initSqlJs from "sql.js";

let seed = 7;
const random = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; }, near = (v, by) => v + (random() + random() - 1) * by;
const db = new (await initSqlJs()).Database();
function table(name, columns, rows) {
  db.run(`CREATE TABLE ${name} (id INTEGER PRIMARY KEY, ${columns})`);
  const names = columns.split(",").map((c) => c.trim().split(" ")[0]);
  for (const row of rows) db.run(`INSERT INTO ${name} (${names}) VALUES (${names.map(() => "?")})`, row);
}

const flow = { "Jan 2026": [9000, 14000, 0, 5000], "Jan 2027": [7000, 16000, 6000, 9000], "Jan 2028": [6000, 12000, 15000, 14000], "Jan 2030": [8000, 0, 36000, 24000] };
table("money", "step TEXT, name TEXT, value REAL", Object.entries(flow).flatMap(([step, v]) => ["Everyday account", "Fixed deposit", "Index fund", "Pension"].map((n, i) => [step, n, v[i]])));

table("writing", "day TEXT, words INTEGER", Array.from({ length: 371 }, (_, i) => {
  const d = new Date(Date.UTC(2025, 3, 7 + i)), weekend = [0, 6].includes(d.getUTCDay()), season = 0.55 + 0.45 * Math.sin((i / 371) * Math.PI * 3 - 1);
  return [d.toISOString().slice(0, 10), random() < (weekend ? 0.55 : 0.18) ? 0 : Math.max(60, Math.round(near(1100 * season + 250, 700)))];
}));

table("task", "name TEXT, team TEXT, start TEXT, finish TEXT, done REAL", [
  ["Permits", "Office", "2026-03-02", "2026-03-27", 1], ["Book 24 stalls", "Vendors", "2026-03-09", "2026-04-17", 1], ["Poster and site", "Publicity", "2026-03-16", "2026-04-10", 1],
  ["Stage and power", "Site", "2026-03-30", "2026-04-20", 0.8], ["Press and radio", "Publicity", "2026-04-13", "2026-05-15", 0.35], ["Hygiene checks", "Vendors", "2026-04-20", "2026-05-08", 0.15],
  ["Volunteers", "Office", "2026-04-20", "2026-05-13", 0.1], ["Build the site", "Site", "2026-05-11", "2026-05-15", 0], ["Festival weekend", "Site", "2026-05-16", "2026-05-17", 0],
]);

table("deal", "title TEXT, note TEXT, value REAL, stage TEXT", [
  ["Oak & Ember", "Menu redesign", 2400, "Lead"], ["Lumen Dental", "Asked for examples", 1800, "Lead"], ["Fjord Bikes", "Call on Tuesday", 5200, "Talking"], ["Mira Yoga", "New logo", 1500, "Talking"],
  ["Northside School", "Yearbook, 180 pages", 6800, "Proposal"], ["Palmetto Tea", "Packaging, 6 tins", 4300, "Proposal"], ["Atlas Movers", "Van lettering", 3100, "Won"], ["Hotel Verde", "Signs", 7400, "Won"],
]);

table("card", "front TEXT, back TEXT, wait INTEGER DEFAULT 0, due TEXT DEFAULT ''", [
  ["Which carpal bone breaks most often?", "The scaphoid", 4, "2026-01-05"], ["How many carpal bones are there?", "Eight, in two rows", 2, "2026-01-06"], ["Which bone does the thumb's metacarpal meet?", "The trapezium", 2, "2026-01-06"],
  ["Which carpal bone sits on another, like a pea?", "The pisiform, on the triquetrum", 0, "2026-01-07"], ["How many phalanges has the thumb?", "Two", 16, "2999-01-01"], ["Which is the largest carpal bone?", "The capitate", 16, "2999-01-01"], ["Which carpal bone has a hook?", "The hamate", 8, "2999-01-01"],
]);

table("trial", "light REAL, growth REAL, kind TEXT", ["Genovese", "Thai"].flatMap((kind, k) => Array.from({ length: 24 }, (_, i) => { const light = Number((6 + (i / 23) * 10).toFixed(1)); return [light, Number(near([2, 4][k] + light * [1.25, 0.6][k], 3).toFixed(1)), kind]; })));

table("stock", "name TEXT, unit TEXT, have REAL, low REAL, full REAL", [
  ["Espresso beans", "kg", 4, 6, 24], ["Oat milk", "l", 9, 10, 40], ["Whole milk", "l", 26, 12, 40], ["Paper cups", "packs", 11, 5, 20], ["Lids", "packs", 14, 5, 20], ["Cane sugar", "kg", 7, 3, 10], ["Cocoa", "kg", 5, 2, 8],
]);

table("visit", "month TEXT, search INTEGER, newsletter INTEGER, social INTEGER", ["May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec", "Jan", "Feb", "Mar", "Apr"].map((m, i) => [m, Math.round(near(2100 + i * 470, 500)), Math.round(near(1500 + i * 190, 260)), Math.round(near(2300 - i * 110, 420))]));

table("contact", "name TEXT, email TEXT, note TEXT", [
  ["Ada Moreau", "ada@example.com", "Printer, fast"], ["Ben Okafor", "ben@example.com", "Van on Fridays"], ["Chiara Lund", "chiara@example.com", "Prefers calls"], ["Dev Patel", "dev@example.com", "Photos"],
]);

const DAYS = { Mon: 0.5, Tue: 0.55, Wed: 0.65, Thu: 0.75, Fri: 1.05, Sat: 1.3, Sun: 1.1 };
table("hour", "day TEXT, hour TEXT, guests INTEGER", Object.entries(DAYS).flatMap(([day, k]) => Array.from({ length: 12 }, (_, i) => { const h = 11 + i, busy = 42 * Math.exp(-((h - 12.7) ** 2) / 2.2) + 58 * Math.exp(-((h - 19.2) ** 2) / 3) + 5; return [day, String(h), Math.max(0, Math.round(near(busy * k, 7)))]; })));

fs.writeFileSync(new URL("../example/vault/data/demo.sqlite", import.meta.url), db.export());
