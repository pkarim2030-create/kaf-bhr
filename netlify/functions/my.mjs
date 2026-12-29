// صاحب الاستراحة: يقرأ ويعدّل جداول استراحاته هو بس، وأرقامه
// الاستراحة المختارة تيي في الرابط ?pool=r8، ولازم تكون من استراحات الحساب
import { store, json, fail, verify, cleanMonths, cleanPhones, cleanBookings, cleanSources, cleanPrices, poolsOf, labelsOf, body } from "../lib/core.mjs";
import { syncFeed } from "../lib/feed.mjs";

export default async (req) => {
  const tok = await verify(req);
  if (!tok || tok.role !== "owner") return fail("لازم تسجل دخول", 401);
  const st = store();
  const acct = await st.get("acct/" + tok.u, { type: "json" });
  const pools = poolsOf(acct);
  // إذا الأدمن حذف الحساب أو غيّر الرقم السري أو شال استراحة، الدخول القديم يبطل
  const same = tok.c !== undefined ? tok.c === (acct?.created || "") : pools.includes(tok.pool);
  if (!acct || !pools.length || !same || (acct.tv || 0) !== tok.tv) return fail("انتهى الدخول، سجّل من جديد", 401);
  const want = new URL(req.url).searchParams.get("pool");
  // الصلاحية من الحساب نفسه، مو من الطلب: التعديل على استراحة مو له مرفوض
  if (want && !pools.includes(want) && req.method !== "GET") return fail("هذي الاستراحة مو في حسابك", 403);
  const pool = want && pools.includes(want) ? want : pools[0];
  const labels = labelsOf(acct);
  const key = "sched/" + pool;
  const bkey = "book/" + pool; // تفاصيل الحجوزات: خاصة، ما تطلع في /api/schedules أبداً
  const pkey = "price/" + pool; // الأسعار: عامة، تطلع للزبائن في /api/schedules

  if (req.method === "GET") {
    await syncFeed(st);
    const s = (await st.get(key, { type: "json" })) || null;
    const bk = (await st.get(bkey, { type: "json" })) || { months: {} };
    const pr = (await st.get(pkey, { type: "json" })) || null;
    return json({ username: tok.u, pool, pools: pools.map((id) => ({ id, label: labels[id] || "" })), sched: s, prices: pr, bookings: bk.months || {}, phones: acct.phones || [], label: labels[pool] || "", sources: acct.sources || [] });
  }

  if (req.method === "PUT") {
    const b = await body(req);
    if (!b) return fail("طلب غير صحيح");
    const res = {};
    if (b.months !== undefined) {
      const m = cleanMonths(b.months);
      if (!m) return fail("الجدول فيه خطأ");
      const cur = (await st.get(key, { type: "json" })) || { months: {} };
      const next = { months: { ...cur.months, ...m }, u: new Date().toISOString(), by: tok.u };
      await st.setJSON(key, next);
      res.sched = next;
    }
    if (b.bookings !== undefined) {
      const bk = cleanBookings(b.bookings);
      if (!bk) return fail("تفاصيل الحجز فيها خطأ");
      const cur = (await st.get(bkey, { type: "json" })) || { months: {} };
      const nextB = { months: { ...cur.months, ...bk }, u: new Date().toISOString() };
      await st.setJSON(bkey, nextB);
      res.bookings = nextB.months;
    }
    if (b.prices !== undefined) {
      const pr = cleanPrices(b.prices);
      if (!pr) return fail("الأسعار فيها خطأ");
      const next = { ...pr, u: new Date().toISOString(), by: tok.u };
      await st.setJSON(pkey, next);
      res.prices = next;
      // تنبيه لكاف على تليجرام إن صاحب الاستراحة غيّر أسعاره
      fetch("https://hqjggytrwldwnamufqzs.supabase.co/functions/v1/notify", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ pool, site: new URL(req.url).origin }),
      }).catch(() => {});
    }
    // اسم خاص يختاره صاحب الاستراحة: يطلع بس في صورة الجدول اللي يرسلها، مو في الموقع
    const acctNext = { ...acct };
    if (b.label !== undefined) {
      const l = String(b.label ?? "").replace(/\s+/g, " ").trim();
      if (l.length > 40) return fail("الاسم طويل، خله 40 حرف أو أقل");
      acctNext.labels = { ...labels, [pool]: l };
      delete acctNext.label;
      res.label = l;
    }
    if (b.phones !== undefined) {
      const p = cleanPhones(b.phones);
      if (!p) return fail("في رقم غير صحيح");
      acctNext.phones = p;
      res.phones = p;
    }
    if (b.sources !== undefined) {
      const src = cleanSources(b.sources);
      if (!src) return fail("جهات الحجز فيها خطأ");
      acctNext.sources = src;
      res.sources = src;
    }
    if (b.label !== undefined || b.phones !== undefined || b.sources !== undefined) await st.setJSON("acct/" + tok.u, acctNext);
    return json({ ok: true, ...res });
  }

  return fail("method", 405);
};

export const config = { path: "/api/my" };
