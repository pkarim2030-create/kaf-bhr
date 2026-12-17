// الأدمن: يسوي حسابات أصحاب الاستراحات ويحذفها ويغيّر أرقامها السرية
import { store, json, fail, verify, hashPw, USER_RE, POOL_RE, body } from "../lib/core.mjs";

export default async (req) => {
  const tok = await verify(req);
  if (!tok || tok.role !== "admin") return fail("لازم تسجل دخول كأدمن", 401);
  const st = store();

  if (req.method === "GET") {
    const { blobs } = await st.list({ prefix: "acct/" });
    const accounts = await Promise.all(
      blobs.map(async ({ key }) => {
        const a = await st.get(key, { type: "json" });
        return a && { username: key.slice(5), pool: a.pool, phones: (a.phones || []).length, created: a.created };
      })
    );
    const { blobs: sb } = await st.list({ prefix: "sched/" });
    const updated = {};
    await Promise.all(sb.map(async ({ key }) => { const s = await st.get(key, { type: "json" }); if (s) updated[key.slice(6)] = s.u; }));
    return json({ accounts: accounts.filter(Boolean), updated });
  }

  if (req.method === "POST") {
    const b = await body(req);
    const user = String(b?.username ?? "").trim().toLowerCase();
    if (!USER_RE.test(user) || user === "admin")
      return fail("اسم المستخدم لازم يكون 3 إلى 32 حرف إنجليزي صغير أو أرقام (بدون مسافات)");
    const key = "acct/" + user;
    const cur = await st.get(key, { type: "json" });

    if (b.action === "delete") {
      await st.delete(key);
      return json({ ok: true });
    }

    if (b.action === "save") {
      const pool = String(b.pool ?? "");
      if (!POOL_RE.test(pool)) return fail("اختر الاستراحة");
      const pw = b.password ? String(b.password) : "";
      if (!cur && !pw) return fail("اكتب رقم سري للحساب الجديد");
      if (pw && pw.length < 6) return fail("الرقم السري لازم 6 خانات على الأقل");
      const next = { ...(cur || { phones: [], created: new Date().toISOString(), tv: 0 }), pool };
      if (pw) Object.assign(next, await hashPw(pw), { tv: (cur?.tv || 0) + (cur ? 1 : 0) });
      if (cur && cur.pool !== pool) next.tv = (next.tv || 0) + 1;
      await st.setJSON(key, next);
      return json({ ok: true, created: !cur });
    }
    return fail("طلب غير معروف");
  }

  return fail("method", 405);
};

export const config = { path: "/api/admin" };
