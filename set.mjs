// node set.mjs <pools.js> <api.json> <pool> 2027-01 14=X 15=M 18=free ...   (all months kept as the site shows them now)
import fs from "node:fs"; import vm from "node:vm"; import path from "node:path";
const [pf, af, id, mk, ...ch] = process.argv.slice(2);
const w = {}; vm.runInNewContext(fs.readFileSync(pf, "utf8"), { window: w });
const p = w.KAF_POOLS.find((x) => x.id === id); if (!p) throw Error("no pool " + id);
if (!/^20\d\d-(0[1-9]|1[0-2])$/.test(mk)) throw Error("bad month " + mk);
const f = path.join(import.meta.dirname, "sched.json"); const feed = JSON.parse(fs.readFileSync(f, "utf8"));
const api = JSON.parse(fs.readFileSync(af, "utf8")).pools[id] || {};
let u = api.u, ms = { ...(p.ms || (p.a ? { "2026-12": p.a } : {})), ...(api.months || {}) };
for (const k of new Set([...Object.keys(ms), ...Object.keys(p.fx?.m || {})])) ms[k] = w.KAF_FIX(p, u, k, ms[k] || {});
const e = feed[id]; if (e && (!u || Date.parse(e.u) > Date.parse(u))) ms = { ...ms, ...e.months }; // not picked up yet
const m = (ms[mk] = { ...ms[mk] }), n = new Date(+mk.slice(0, 4), +mk.slice(5), 0).getDate(), opened = [];
for (const c of ch) {
  const [d, v] = c.split("="); if (!(+d >= 1 && +d <= n) || !["X", "S", "M", "free"].includes(v)) throw Error("bad " + c);
  const was = m[d]; if (was && was !== v && v !== "X") opened.push(`${d}: ${was} -> ${v}`);
  if (v === "free") delete m[d]; else m[d] = v;
}
const now = new Date().toISOString().slice(0, 7);
const keep = Object.keys(ms).filter((k) => k >= now).sort(); if (keep.length > 3) throw Error("more than 3 months: " + keep);
feed[id] = { u: new Date().toISOString(), months: Object.fromEntries(keep.map((k) => [k, ms[k]])) };
fs.writeFileSync(f, JSON.stringify(feed, null, 1) + "\n");
console.log(id, p.n, mk, JSON.stringify(m)); if (opened.length) console.log("OPENED (ask Karim first):", opened.join(", "));
