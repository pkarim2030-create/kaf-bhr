# تحديث جداول الاستراحات بدون نشر الموقع
فرع بيانات بس. الموقع يقرا `sched.json` من هني وينسخ الجديد في مخزن الجداول (netlify/lib/feed.mjs في main).

1. Clone `main` (for pools.js) and this branch `jadawel` side by side.
2. Open https://kaf-bhr.com/api/schedules in a browser and save its JSON as api.json (always fresh, before each update).
3. `node set.mjs ../main/pools.js api.json r8 2027-01 14=X 15=M 18=free`
   X both periods booked · S only morning free · M only evening free · free = both free.
   It keeps the other days and months as the site shows them now. If it prints OPENED, ask Karim before pushing.
4. Commit and push sched.json to `jadawel` only. Never push to main for a schedule (15 Netlify credits).
5. Up to about 5 minutes later, check the day on /api/schedules.
If the owner saves in his own panel after `u`, his schedule wins.
