// أدوات مشتركة للسيرفر: التخزين، الدخول، والتحقق من البيانات
import { getStore } from "@netlify/blobs";
import crypto from "node:crypto";
import { promisify } from "node:util";

const scrypt = promisify(crypto.scrypt);

export const store = () => getStore({ name: "kaf", consistency: "strong" });

export const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });

export const fail = (msg, status = 400) => json({ error: msg }, status);

const env = (k) => (globalThis.Netlify?.env?.get?.(k) ?? process.env[k]) || "";

export const adminPassword = () => env("ADMIN_PASSWORD");

// مفتاح التوقيع: من إعدادات Netlify إذا موجود، وإلا السيرفر يسويه لحاله مرة وحدة ويحفظه
let SECRET = null;
async function secret() {
  if (SECRET) return SECRET;
  const e = env("SESSION_SECRET");
  if (e.length >= 16) return (SECRET = e);
  const st = store();
  let s = await st.get("cfg/secret", { type: "json" });
  if (!s) {
    await st.setJSON("cfg/secret", { k: crypto.randomBytes(48).toString("base64url") }, { onlyIfNew: true });
    s = await st.get("cfg/secret", { type: "json" });
  }
  return (SECRET = s.k);
}

const b64u = (b) => Buffer.from(b).toString("base64url");
const hmac = async (s) => crypto.createHmac("sha256", await secret()).update(s).digest("base64url");

// توكن موقّع: ما يقدر أحد يغيّر فيه رقم الاستراحة بدون ما يخرب التوقيع
export async function sign(payload, days = 30) {
  const body = b64u(JSON.stringify({ ...payload, exp: Date.now() + days * 864e5 }));
  return body + "." + (await hmac(body));
}

export async function verify(req) {
  const h = req.headers.get("authorization") || "";
  const t = h.startsWith("Bearer ") ? h.slice(7) : "";
  const [body, sig] = t.split(".");
  if (!body || !sig) return null;
  const good = Buffer.from(await hmac(body));
  const got = Buffer.from(sig);
  if (good.length !== got.length || !crypto.timingSafeEqual(good, got)) return null;
  try {
    const p = JSON.parse(Buffer.from(body, "base64url").toString());
    return p.exp > Date.now() ? p : null;
  } catch {
    return null;
  }
}

// رمز الإعداد لمرة وحدة: نحفظ بصمته بس (مو الرمز نفسه)، ويبطل بعد ما ينحط رقم الأدمن
export const SETUP_HASH = "e6d2555536bae5400a84133b82bcc4ab7a49b6296e7a913fb05efbb84294f594";
export const setupOk = (code) => {
  const h = crypto.createHash("sha256").update(String(code).toUpperCase().replace(/[^A-Z0-9]/g, "")).digest();
  return crypto.timingSafeEqual(h, Buffer.from(SETUP_HASH, "hex"));
};

export async function hashPw(pw) {
  const salt = crypto.randomBytes(16);
  const h = await scrypt(String(pw), salt, 64);
  return { salt: salt.toString("base64"), hash: h.toString("base64") };
}

export async function checkPw(pw, rec) {
  if (!rec?.salt || !rec?.hash) return false;
  const h = await scrypt(String(pw), Buffer.from(rec.salt, "base64"), 64);
  const want = Buffer.from(rec.hash, "base64");
  return h.length === want.length && crypto.timingSafeEqual(h, want);
}

export function sameSecret(a, b) {
  const x = crypto.createHash("sha256").update(String(a)).digest();
  const y = crypto.createHash("sha256").update(String(b)).digest();
  return crypto.timingSafeEqual(x, y);
}

export const USER_RE = /^[a-z0-9_.-]{3,32}$/;
export const POOL_RE = /^[a-z]\d{1,4}$/;
// استراحات الحساب: ممكن أكثر من وحدة. الحسابات القديمة فيها pool وحدة بس
export const poolsOf = (acct) => (Array.isArray(acct?.pools) && acct.pools.length ? acct.pools : acct?.pool ? [acct.pool] : []);
// الاسم الخاص لكل استراحة بروحها. label القديم يخص الاستراحة الأساسية
export const labelsOf = (acct) => ({ ...(acct?.label && acct?.pool ? { [acct.pool]: acct.label } : {}), ...(acct?.labels || {}) });

const MONTH_RE = /^20\d\d-(0[1-9]|1[0-2])$/;

// الجدول: { "2026-12": { "18": "M", "25": "X" } }  — M محجوز صباحي، S محجوز مسائي، X محجوز الفترتين
export function cleanMonths(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const out = {};
  const keys = Object.keys(input);
  if (keys.length > 3) return null;
  for (const mk of keys) {
    if (!MONTH_RE.test(mk)) return null;
    const m = input[mk];
    if (!m || typeof m !== "object" || Array.isArray(m)) return null;
    const days = new Date(+mk.slice(0, 4), +mk.slice(5, 7), 0).getDate();
    out[mk] = {};
    for (const [d, v] of Object.entries(m)) {
      const n = Number(d);
      if (!Number.isInteger(n) || n < 1 || n > days) return null;
      if (v === "B") continue;
      if (!["S", "M", "X", "C"].includes(v)) return null;
      out[mk][String(n)] = v === "C" ? "X" : v; // "مغلق" انشالت: اليوم المغلق ينحفظ محجوز
    }
  }
  return out;
}

const money = (v) => {
  const m = String(v ?? "").replace(/[٠-٩]/g, (c) => "٠١٢٣٤٥٦٧٨٩".indexOf(c)).replace(/[^\d.]/g, "").match(/^\d{0,6}(\.\d{0,3})?/);
  return m && m[0] !== "." ? m[0].replace(/\.$/, "") : "";
};

export function cleanSources(list) {
  if (!Array.isArray(list) || list.length > 30) return null;
  const out = [];
  for (const x of list) {
    const t = String(x ?? "").replace(/\s+/g, " ").trim().slice(0, 40);
    if (t && !out.includes(t)) out.push(t);
  }
  return out;
}

// تفاصيل الحجوزات (خاصة بصاحب الاستراحة): { "2026-12": { "18": { "S": {n,p,s,t}, "M": {...} } } }
// S الفترة الصباحية، M المسائية، A اليوم كامل (للمخيمات)
export function cleanBookings(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const keys = Object.keys(input);
  if (keys.length > 3) return null;
  const out = {};
  const str = (v, n) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, n);
  for (const mk of keys) {
    if (!MONTH_RE.test(mk)) return null;
    const m = input[mk];
    if (!m || typeof m !== "object" || Array.isArray(m)) return null;
    const days = new Date(+mk.slice(0, 4), +mk.slice(5, 7), 0).getDate();
    out[mk] = {};
    for (const [d, per] of Object.entries(m)) {
      const n = Number(d);
      if (!Number.isInteger(n) || n < 1 || n > days || !per || typeof per !== "object") return null;
      for (const [k, b] of Object.entries(per)) {
        if (!["S", "M", "A", "C"].includes(k) || !b || typeof b !== "object") return null; // C: سبب الإغلاق
        const rec = {
          n: str(b.n, 60),
          p: String(b.p ?? "").replace(/[^\d+]/g, "").slice(0, 16),
          s: str(b.s, 40),
          t: String(b.t ?? "").trim().slice(0, 300),
          d: money(b.d), // المقدم
          tot: money(b.tot), // السعر الكلي
        };
        if (!rec.n && !rec.p && !rec.s && !rec.t && !rec.d && !rec.tot) continue;
        (out[mk][String(n)] ||= {})[k] = rec;
      }
    }
  }
  return out;
}

// أسعار صاحب الاستراحة: السعر الأصلي (v) والعرض (o) اختياري، وأيام خاصة، والتأمين، وأوقات الفترات
// { r:{v,o}, h:{v,o}, sp:[{d:"2026-12-31",t,v,o}], ins, tS:[from,to], tM:[from,to], tA:[from,to], note }
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
export function cleanPrices(x) {
  if (!x || typeof x !== "object" || Array.isArray(x)) return null;
  const vo = (o) => {
    if (!o || typeof o !== "object") return null;
    const v = money(o.v), off = money(o.o);
    if (!v) return null;
    return off && +off > 0 && +off < +v ? { v, o: off } : { v };
  };
  const out = { r: vo(x.r), h: vo(x.h), sp: [], ins: money(x.ins) };
  if (Array.isArray(x.sp)) {
    if (x.sp.length > 30) return null;
    for (const q of x.sp) {
      const d = String(q?.d ?? "");
      if (!/^20\d\d-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(d)) continue;
      const p = vo(q);
      if (!p) continue;
      out.sp.push({ d, t: String(q.t ?? "").replace(/\s+/g, " ").trim().slice(0, 40), ...p });
    }
    out.sp.sort((a, b) => a.d.localeCompare(b.d));
  }
  for (const k of ["tS", "tM", "tA"]) {
    const a = x[k];
    if (Array.isArray(a) && a.length === 2 && TIME_RE.test(a[0]) && TIME_RE.test(a[1])) out[k] = [a[0], a[1]];
  }
  // نظام الحجز: per "1" فترة وحدة، "2" فترتين. flex: الزبون يختار الوقت، hr عدد الساعات في اليوم العادي و hh في الويكند
  if (x.per === "1" || x.per === "2") out.per = x.per;
  if (out.per === "1" && x.flex) {
    const hrs = (v) => { const n = Math.round(+money(v)); return n >= 1 && n <= 24 ? String(n) : ""; };
    const hr = hrs(x.hr);
    if (!hr) return null;
    out.flex = 1; out.hr = hr; out.hh = hrs(x.hh);
  }
  out.xh = money(x.xh); // سعر الساعة الإضافية
  out.note = String(x.note ?? "").replace(/\s+/g, " ").trim().slice(0, 120);
  return out;
}

export function cleanPhones(list) {
  if (!Array.isArray(list) || list.length > 50) return null;
  const out = [];
  for (const x of list) {
    const name = String(x?.name ?? "").trim().slice(0, 40);
    const num = String(x?.num ?? "").replace(/\D/g, "");
    if (num.length < 8 || num.length > 15) return null;
    if (!out.some((o) => o.num === num)) out.push({ name, num });
  }
  return out;
}

// حماية من التخمين: بعد 8 محاولات غلط، يتقفل الحساب 15 دقيقة
export async function tooMany(st, user) {
  const r = await st.get("fail/" + user, { type: "json" });
  return r && r.n >= 8 && Date.now() - r.t < 15 * 60e3;
}
export async function noteFail(st, user) {
  const r = (await st.get("fail/" + user, { type: "json" })) || { n: 0, t: 0 };
  const fresh = Date.now() - r.t > 15 * 60e3;
  await st.setJSON("fail/" + user, { n: fresh ? 1 : r.n + 1, t: Date.now() });
}
export const clearFail = (st, user) => st.delete("fail/" + user);

export async function body(req) {
  try {
    return await req.json();
  } catch {
    return null;
  }
}
