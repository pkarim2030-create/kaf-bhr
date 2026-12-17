// للزبائن: يرجّع جداول كل الاستراحات (قراءة بس)
import { store, json, fail } from "../lib/core.mjs";

export default async (req) => {
  if (req.method !== "GET") return fail("method", 405);
  const st = store();
  const { blobs } = await st.list({ prefix: "sched/" });
  const pools = {};
  await Promise.all(
    blobs.map(async ({ key }) => {
      const s = await st.get(key, { type: "json" });
      if (s) pools[key.slice(6)] = { months: s.months || {}, u: s.u };
    })
  );
  return json({ pools });
};

export const config = { path: "/api/schedules" };
