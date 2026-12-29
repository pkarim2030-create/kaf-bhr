// تحديثات كاف للجداول بدون نشر الموقع: ملف sched.json في فرع jadawel على GitHub.
// { "r8": { "u": "2026-12-29T10:45:00Z", "months": { "2027-01": { "14": "X" } } } }  الشهر المكتوب يستبدل الشهر كله
// ينسخ الجديد مرة وحدة في sched/<pool>، نفس مكان لوحة الراعي، فاللوحة والموقع يشوفون نفس الجدول
import { cleanMonths, POOL_RE } from "./core.mjs";

export const FEED = "https://raw.githubusercontent.com/pkarim2030-create/kaf-bhr/jadawel/sched.json";
let last = 0;

export async function syncFeed(st, { url = FEED, gap = 30e3 } = {}) {
  if (Date.now() - last < gap) return;
  last = Date.now();
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(2000) });
    if (!r.ok) return;
    const feed = await r.json();
    await Promise.all(
      Object.entries(feed).map(async ([pool, e]) => {
        const t = Date.parse(e?.u);
        if (!POOL_RE.test(pool) || !t || t > Date.now() + 6e5) return;
        const m = cleanMonths(e.months);
        if (!m) return;
        const key = "sched/" + pool;
        const cur = (await st.get(key, { type: "json" })) || { months: {} };
        // إذا الراعي حفظ جدوله بعد تحديث كاف، جدول الراعي هو اللي يمشي
        if (cur.u && Date.parse(cur.u) >= t) return;
        await st.setJSON(key, { ...cur, months: { ...cur.months, ...m }, u: new Date(t).toISOString(), by: "kaf" });
      })
    );
  } catch {
    // GitHub ما رد: الموقع يكمل بآخر جدول محفوظ
  }
}
