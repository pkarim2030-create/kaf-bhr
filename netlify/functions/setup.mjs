// أول مرة: صاحب الموقع يختار الرقم السري حق الأدمن، باستخدام رمز الإعداد (يشتغل مرة وحدة بس)
import { store, json, fail, hashPw, setupOk, adminPassword, tooMany, noteFail, body } from "../lib/core.mjs";

export default async (req) => {
  const st = store();
  const done = adminPassword().length >= 8 || !!(await st.get("cfg/admin", { type: "json" }));
  if (req.method === "GET") return json({ needed: !done });
  if (req.method !== "POST") return fail("method", 405);
  if (done) return fail("الأدمن متجهز من قبل", 409);
  if (await tooMany(st, "setup")) return fail("محاولات كثيرة، جرّب بعد ربع ساعة", 429);
  const b = await body(req);
  if (!setupOk(b?.code ?? "")) {
    await noteFail(st, "setup");
    return fail("رمز الإعداد غلط", 401);
  }
  const pw = String(b?.password ?? "");
  if (pw.length < 8) return fail("الرقم السري لازم 8 خانات على الأقل");
  const r = await st.setJSON("cfg/admin", { ...(await hashPw(pw)), v: 1, at: new Date().toISOString() }, { onlyIfNew: true });
  if (r && r.modified === false) return fail("الأدمن متجهز من قبل", 409);
  return json({ ok: true });
};

export const config = { path: "/api/setup" };
