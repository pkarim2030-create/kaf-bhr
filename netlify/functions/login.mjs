// تسجيل الدخول: صاحب الاستراحة باسم مستخدم ورقم سري، والأدمن برقم سري خاص
import { store, json, fail, sign, checkPw, sameSecret, adminPassword, USER_RE, tooMany, noteFail, clearFail, body } from "../lib/core.mjs";

export default async (req) => {
  if (req.method !== "POST") return fail("method", 405);
  const b = await body(req);
  const user = String(b?.username ?? "").trim().toLowerCase();
  const pw = String(b?.password ?? "");
  if (!user || !pw) return fail("اكتب اسم المستخدم والرقم السري");
  const st = store();

  if (user === "admin") {
    const ap = adminPassword();
    if (ap.length < 8) return fail("الأدمن غير مفعّل: لازم يتحط ADMIN_PASSWORD في إعدادات Netlify", 503);
    if (await tooMany(st, "admin")) return fail("محاولات كثيرة، جرّب بعد ربع ساعة", 429);
    if (!sameSecret(pw, ap)) {
      await noteFail(st, "admin");
      return fail("الرقم السري غلط", 401);
    }
    await clearFail(st, "admin");
    return json({ token: sign({ role: "admin" }, 7), role: "admin" });
  }

  if (!USER_RE.test(user)) return fail("اسم المستخدم أو الرقم السري غلط", 401);
  if (await tooMany(st, user)) return fail("محاولات كثيرة، جرّب بعد ربع ساعة", 429);
  const acct = await st.get("acct/" + user, { type: "json" });
  if (!acct || !(await checkPw(pw, acct))) {
    await noteFail(st, user);
    return fail("اسم المستخدم أو الرقم السري غلط", 401);
  }
  await clearFail(st, user);
  return json({ token: sign({ role: "owner", u: user, pool: acct.pool, tv: acct.tv || 0 }), role: "owner", pool: acct.pool });
};

export const config = { path: "/api/login" };
