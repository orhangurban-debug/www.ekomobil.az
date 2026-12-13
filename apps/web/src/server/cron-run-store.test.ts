import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { CRON_JOBS, computeCronJobState } from "./cron-run-store";

const NOW = new Date("2026-12-13T12:00:00Z");
const minutesAgo = (m: number) => new Date(NOW.getTime() - m * 60_000).toISOString();

test("cron: heç icra olunmayıbsa never_ran", () => {
  assert.equal(computeCronJobState({ intervalMinutes: 5, now: NOW }), "never_ran");
});

test("cron: son bitmiş icra uğursuzdursa failing", () => {
  assert.equal(
    computeCronJobState({
      intervalMinutes: 5,
      lastRun: { status: "failed", startedAt: minutesAgo(1) },
      lastFinishedRun: { status: "failed", startedAt: minutesAgo(1) },
      lastSuccessAt: minutesAgo(6),
      now: NOW
    }),
    "failing"
  );
});

test("cron: təzə uğurlu icra ok, köhnə uğurlu icra overdue", () => {
  const base = {
    intervalMinutes: 5,
    lastRun: { status: "ok" as const, startedAt: minutesAgo(3) },
    lastFinishedRun: { status: "ok" as const, startedAt: minutesAgo(3) },
    now: NOW
  };
  assert.equal(computeCronJobState({ ...base, lastSuccessAt: minutesAgo(3) }), "ok");
  // 2 interval + 10 dəq tolerans = 20 dəq
  assert.equal(computeCronJobState({ ...base, lastSuccessAt: minutesAgo(19) }), "ok");
  assert.equal(computeCronJobState({ ...base, lastSuccessAt: minutesAgo(21) }), "overdue");
});

test("cron: hələ uğurlu icrası olmayan iş overdue sayılır", () => {
  assert.equal(
    computeCronJobState({
      intervalMinutes: 60,
      lastRun: { status: "running", startedAt: minutesAgo(1) },
      now: NOW
    }),
    "overdue"
  );
});

test("cron: CRON_JOBS siyahısı vercel.json-dakı cron-larla üst-üstə düşür", () => {
  const vercelJson = JSON.parse(
    readFileSync(path.resolve(__dirname, "../../../../vercel.json"), "utf8")
  ) as { crons: Array<{ path: string; schedule: string }> };
  const fromVercel = vercelJson.crons
    .map((c) => ({ name: c.path.replace("/api/cron/", ""), schedule: c.schedule }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const fromRegistry = CRON_JOBS.map((j) => ({ name: j.name, schedule: j.schedule })).sort((a, b) =>
    a.name.localeCompare(b.name)
  );
  assert.deepEqual(fromRegistry, fromVercel);
});
