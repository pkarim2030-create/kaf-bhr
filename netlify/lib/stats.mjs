// إحصائيات الموقع: أعداد بس، بدون أسماء ولا أرقام جوالات ولا IP
// ev/<اليوم>/<الساعة>/<الأحداث>/<رمز>  دفعات اليوم، st/<اليوم>  الأيام المجموعة، on/<كل 5 دقايق>/<رمز الجلسة>  منو في الموقع الحين
import crypto from "node:crypto";
import { POOL_RE } from "./core.mjs";

export const SRC = ["ig", "tt", "wa", "gg", "ap", "xx"]; // انستغرام، تيك توك، واتساب، بحث، التطبيق، غيره
const KINDS = ["v", "f", "q", "b"]; // مشاهدة، مفضلة، استفسار، طلب حجز
export const bh = (t = Date.now()) => new Date(t + 3 * 36e5); // وقت البحرين
export const dayKey = (t) => bh(t).toISOString().slice(0, 10);
export const slot = (t = Date.now()) => Math.floor(t / 3e5);
export const empty = () => ({ n: 0, o: 0, q: 0, b: 0, h: Array(24).fill(0), s: {}, p: {} });

// e: [["h","ig"],["v","r84"],["o"],...]  o/Q/B أول مرة في الزيارة يفتح استراحة / يستفسر / يطلب حجز
export function cleanEvents(list) {
  if (!Array.isArray(list) || !list.length || list.length > 60) return null;
  const out = [];
  for (const x of list) {
    if (!Array.isArray(x)) return null;
    const [k, v] = x;
    if (k === "h") out.push(["h", SRC.includes(v) ? v : "xx"]);
    else if (["o", "Q", "B"].includes(k)) out.push([k]);
    else if (KINDS.includes(k) && typeof v === "string" && POOL_RE.test(v)) out.push([k, v]);
    else return null;
  }
  // كل حدث مرة وحدة بس في الطلب
  return [...new Map(out.map((x) => [x[0] === "h" ? "h" : x.join(":"), x])).values()];
}

export function apply(d, ev, hour) {
  for (const [k, v] of ev) {
    if (k === "h") { d.n++; d.h[hour]++; d.s[v] = (d.s[v] || 0) + 1; }
    else if (k === "o") d.o++;
    else if (k === "Q") d.q++;
    else if (k === "B") d.b++;
    else {
      if (!d.p[v] && Object.keys(d.p).length >= 80) continue;
      const p = (d.p[v] ||= { v: 0, f: 0, q: 0, b: 0 });
      p[k]++;
    }
  }
  return d;
}

export function merge(a, d) {
  for (const k of ["n", "o", "q", "b"]) a[k] += d[k] || 0;
  (d.h || []).forEach((x, i) => (a.h[i] += x));
  for (const [k, x] of Object.entries(d.s || {})) a.s[k] = (a.s[k] || 0) + x;
  for (const [id, x] of Object.entries(d.p || {})) {
    const p = (a.p[id] ||= { v: 0, f: 0, q: 0, b: 0 });
    for (const k of KINDS) p[k] += x[k] || 0;
  }
  return a;
}

// كل دفعة تنكتب في ملف بروحها والأحداث في اسمه: ما يصير زائرين يمسحون عدّ بعض، والقراءة من القائمة بس
const pack = (ev) => ev.map((x) => x.join(".")).join("_");
const unpack = (t) => t.split("_").map((x) => x.split("."));
export async function record(st, ev, now = Date.now()) {
  const hh = String(bh(now).getUTCHours()).padStart(2, "0");
  for (let i = 0; i < ev.length; i += 30)
    await st.set(`ev/${dayKey(now)}/${hh}/${pack(ev.slice(i, i + 30))}/${crypto.randomUUID()}`, "1");
}

// يرجّع { اليوم: أعداده }. الأيام اللي خلصت من يومين تنجمع في ملف واحد st/<اليوم> وتنمسح دفعاتها
export async function readDays(st, now = Date.now()) {
  const [{ blobs: ev }, { blobs: old }] = await Promise.all([st.list({ prefix: "ev/" }), st.list({ prefix: "st/" })]);
  const out = {};
  const closed = new Set(old.map((x) => x.key.slice(3)));
  await Promise.all([...closed].map(async (d) => { out[d] = (await st.get("st/" + d, { type: "json" })) || empty(); }));
  const trash = [];
  for (const { key } of ev) {
    const [, d, hh, e] = key.split("/");
    if (closed.has(d)) { trash.push(key); continue; } // انجمع من قبل
    apply((out[d] ||= empty()), unpack(e), +hh);
  }
  const lim = dayKey(now - 864e5);
  for (const d of Object.keys(out)) if (!closed.has(d) && d < lim) await st.setJSON("st/" + d, out[d], { onlyIfNew: true });
  await Promise.all(trash.slice(0, 400).map((k) => st.delete(k)));
  return out;
}
