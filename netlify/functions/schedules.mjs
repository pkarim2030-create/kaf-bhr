// للزبائن: يرجّع جداول كل الاستراحات (قراءة بس)
import { store, json, fail } from "../lib/core.mjs";
import { syncFeed } from "../lib/feed.mjs";

export default async (req) => {
  if (req.method !== "GET") return fail("method", 405);
  const st = store();
  await syncFeed(st);
  const { blobs } = await st.list({ prefix: "sched/" });
  const pools = {};
  await Promise.all(
    blobs.map(async ({ key }) => {
      const s = await st.get(key, { type: "json" });
      if (s) pools[key.slice(6)] = { months: s.months || {}, u: s.u };
    })
  );
  const pr = await st.list({ prefix: "price/" });
  await Promise.all(
    pr.blobs.map(async ({ key }) => {
      const p = await st.get(key, { type: "json" });
      if (!p) return;
      const id = key.slice(6);
      const { by, ...pub } = p; // اسم المستخدم ما يطلع للزبائن
      (pools[id] ||= { months: {} }).prices = pub;
    })
  );
  return json({ pools });
};

export const config = { path: "/api/schedules" };
