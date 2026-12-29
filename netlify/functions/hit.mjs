// عدّاد الموقع: يستقبل الأعداد من صفحة الزبون، وما يرجّع أي شي
import { store, body } from "../lib/core.mjs";
import { cleanEvents, record, slot } from "../lib/stats.mjs";

const done = (s = 204) => new Response(null, { status: s, headers: { "cache-control": "no-store" } });

export default async (req) => {
  if (req.method !== "POST") return done(405);
  let host = "";
  try { host = new URL(req.headers.get("origin") || "").host; } catch {}
  if (host !== new URL(req.url).host) return done(403);
  const b = await body(req);
  const sid = String(b?.s ?? "");
  if (!/^[a-z0-9]{8,24}$/.test(sid)) return done(400);
  const st = store();
  const jobs = [st.set(`on/${slot()}/${sid}`, "1")];
  if (b.e?.length) {
    const ev = cleanEvents(b.e);
    if (!ev) return done(400);
    jobs.push(record(st, ev));
  }
  await Promise.all(jobs);
  // تنظيف خفيف لسجل "منو في الموقع الحين"
  if (Math.random() < 0.03) {
    const { blobs } = await st.list({ prefix: "on/" });
    await Promise.all(blobs.filter((x) => +x.key.split("/")[1] < slot() - 2).slice(0, 150).map((x) => st.delete(x.key)));
  }
  return done();
};

export const config = { path: "/api/hit" };
