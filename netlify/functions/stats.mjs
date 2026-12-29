// أرقام الإحصائيات: للأدمن بس
import { store, json, fail, verify } from "../lib/core.mjs";
import { dayKey, slot, empty, merge, readDays } from "../lib/stats.mjs";

export default async (req) => {
  if (req.method !== "GET") return fail("method", 405);
  const tok = await verify(req);
  if (!tok || tok.role !== "admin") return fail("لازم تسجل دخول كأدمن", 401);
  const q = Number(new URL(req.url).searchParams.get("d"));
  const n = [1, 7, 30].includes(q) ? q : 7;
  const st = store();
  const now = Date.now();
  const days = Array.from({ length: n }, (_, i) => dayKey(now - (n - 1 - i) * 864e5));

  const [all, a, b] = await Promise.all([
    readDays(st, now),
    st.list({ prefix: `on/${slot(now)}/` }),
    st.list({ prefix: `on/${slot(now) - 1}/` }),
  ]);
  const live = new Set([...a.blobs, ...b.blobs].map((x) => x.key.split("/")[2])).size;
  const since = Object.keys(all).sort()[0] || null;
  const sum = empty();
  for (const d of days) if (all[d]) merge(sum, all[d]);
  return json({ live, since, days: days.map((d) => [d, all[d]?.n || 0]), ...sum });
};

export const config = { path: "/api/stats" };
