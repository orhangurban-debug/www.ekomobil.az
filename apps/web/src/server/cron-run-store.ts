import { getPgPool } from "@/lib/postgres";

/**
 * Cron işlərinin icra jurnalı (cron_runs). Hər işə salınma başlanğıcda "running" kimi yazılır,
 * sonda "ok" və ya "failed" ilə bağlanır. Admin "Sistem sağlamlığı" paneli son icraları,
 * xətaları və gecikən işləri buradan oxuyur.
 */

export type CronJobName =
  | "close-auctions"
  | "auction-sla-reminders"
  | "expire-listings"
  | "archive-support-requests"
  | "escalate-user-reports";

export interface CronJobDefinition {
  name: CronJobName;
  label: string;
  /** vercel.json-dakı cədvəl (məlumat üçün). */
  schedule: string;
  /** İki ardıcıl işə salınma arasındakı maksimum interval (dəqiqə). */
  intervalMinutes: number;
}

export const CRON_JOBS: CronJobDefinition[] = [
  { name: "close-auctions", label: "Bitmiş hərracları bağla", schedule: "*/5 * * * *", intervalMinutes: 5 },
  { name: "auction-sla-reminders", label: "Hərrac SLA xatırlatmaları", schedule: "*/10 * * * *", intervalMinutes: 10 },
  { name: "expire-listings", label: "Elan müddətlərinin bitməsi", schedule: "0 6,18 * * *", intervalMinutes: 12 * 60 },
  { name: "archive-support-requests", label: "Dəstək müraciətlərinin arxivi", schedule: "0 3 * * *", intervalMinutes: 24 * 60 },
  { name: "escalate-user-reports", label: "Şikayətlərin eskalasiyası", schedule: "0 4 * * *", intervalMinutes: 24 * 60 }
];

export type CronRunStatus = "running" | "ok" | "failed";

export interface CronRunRecord {
  job: string;
  status: CronRunStatus;
  startedAt: string;
  finishedAt?: string;
  durationMs?: number;
  error?: string;
}

export type CronJobHealthState = "ok" | "failing" | "overdue" | "never_ran";

export interface CronJobHealth {
  job: CronJobDefinition;
  state: CronJobHealthState;
  lastRun?: CronRunRecord;
  lastSuccessAt?: string;
  failuresLast24h: number;
  runsLast24h: number;
}

let cronRunsEnsured = false;

async function ensureCronRunsTable(): Promise<void> {
  if (cronRunsEnsured) return;
  const pool = getPgPool();
  // Mənbə: scripts/migrations/071_cron_runs_and_session_revocation.sql. Burada yalnız
  // miqrasiya hələ işlədilməyibsə ilk istifadədə yaradılır (prosesdə bir dəfə).
  await pool.query(`
    CREATE TABLE IF NOT EXISTS cron_runs (
      id BIGSERIAL PRIMARY KEY,
      job TEXT NOT NULL,
      status TEXT NOT NULL,
      started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      finished_at TIMESTAMPTZ,
      duration_ms INTEGER,
      summary JSONB,
      error TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_cron_runs_job_started ON cron_runs (job, started_at DESC);
  `);
  cronRunsEnsured = true;
}

function truncate(value: string, max = 1000): string {
  return value.length > max ? `${value.slice(0, max)}…` : value;
}

async function recordRunStart(job: CronJobName): Promise<number | null> {
  try {
    await ensureCronRunsTable();
    const result = await getPgPool().query<{ id: string }>(
      `INSERT INTO cron_runs (job, status) VALUES ($1, 'running') RETURNING id`,
      [job]
    );
    return Number(result.rows[0]?.id ?? 0) || null;
  } catch (error) {
    console.error(`[cron-run-store] start yazıla bilmədi (${job}):`, error);
    return null;
  }
}

async function recordRunFinish(input: {
  runId: number | null;
  job: CronJobName;
  status: "ok" | "failed";
  durationMs: number;
  summary?: unknown;
  error?: string;
}): Promise<void> {
  try {
    await ensureCronRunsTable();
    const pool = getPgPool();
    const summaryJson = input.summary === undefined ? null : JSON.stringify(input.summary);
    if (input.runId) {
      await pool.query(
        `UPDATE cron_runs
         SET status = $2, finished_at = NOW(), duration_ms = $3, summary = $4::jsonb, error = $5
         WHERE id = $1`,
        [input.runId, input.status, input.durationMs, summaryJson, input.error ?? null]
      );
    } else {
      await pool.query(
        `INSERT INTO cron_runs (job, status, finished_at, duration_ms, summary, error)
         VALUES ($1, $2, NOW(), $3, $4::jsonb, $5)`,
        [input.job, input.status, input.durationMs, summaryJson, input.error ?? null]
      );
    }
    // Jurnal sonsuz böyüməsin: 30 gündən köhnə qeydləri təmizlə (ucuz, indeksli).
    if (Math.random() < 0.05) {
      await pool.query(`DELETE FROM cron_runs WHERE started_at < NOW() - INTERVAL '30 days'`);
    }
  } catch (error) {
    console.error(`[cron-run-store] nəticə yazıla bilmədi (${input.job}):`, error);
  }
}

/**
 * Cron işini icra edib nəticəsini jurnala yazır. İşin xətası yenidən atılır ki, route 500
 * qaytarsın (Vercel Cron yalnız qeyri-2xx cavabı uğursuz sayır).
 */
export async function runCronJob<T>(job: CronJobName, fn: () => Promise<T>): Promise<T> {
  const startedAt = Date.now();
  const runId = await recordRunStart(job);
  try {
    const result = await fn();
    await recordRunFinish({ runId, job, status: "ok", durationMs: Date.now() - startedAt, summary: result });
    return result;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[cron/${job}]`, error);
    await recordRunFinish({
      runId,
      job,
      status: "failed",
      durationMs: Date.now() - startedAt,
      error: truncate(message)
    });
    throw error;
  }
}

/**
 * İşin sağlamlıq vəziyyətini hesablayır (saf funksiya — test olunur).
 * - never_ran: heç bir qeyd yoxdur
 * - failing: son bitmiş icra uğursuzdur
 * - overdue: son uğurlu icra 2 intervaldan (+10 dəq tolerans) köhnədir
 */
export function computeCronJobState(input: {
  intervalMinutes: number;
  lastRun?: Pick<CronRunRecord, "status" | "startedAt">;
  lastFinishedRun?: Pick<CronRunRecord, "status" | "startedAt">;
  lastSuccessAt?: string;
  now?: Date;
}): CronJobHealthState {
  const now = input.now ?? new Date();
  if (!input.lastRun) return "never_ran";
  if (input.lastFinishedRun?.status === "failed") return "failing";
  const graceMs = (input.intervalMinutes * 2 + 10) * 60_000;
  const lastSuccessMs = input.lastSuccessAt ? new Date(input.lastSuccessAt).getTime() : NaN;
  if (!Number.isFinite(lastSuccessMs) || now.getTime() - lastSuccessMs > graceMs) return "overdue";
  return "ok";
}

export async function getCronJobsHealth(): Promise<{ ok: true; jobs: CronJobHealth[] } | { ok: false; error: string }> {
  try {
    await ensureCronRunsTable();
    const pool = getPgPool();
    const [latest, latestFinished, stats] = await Promise.all([
      pool.query<{
        job: string;
        status: CronRunStatus;
        started_at: Date;
        finished_at: Date | null;
        duration_ms: number | null;
        error: string | null;
      }>(
        `SELECT DISTINCT ON (job) job, status, started_at, finished_at, duration_ms, error
         FROM cron_runs
         ORDER BY job, started_at DESC`
      ),
      pool.query<{ job: string; status: CronRunStatus; started_at: Date }>(
        `SELECT DISTINCT ON (job) job, status, started_at
         FROM cron_runs
         WHERE status <> 'running'
         ORDER BY job, started_at DESC`
      ),
      pool.query<{ job: string; runs: string; failures: string; last_success_at: Date | null }>(
        `SELECT job,
                COUNT(*) FILTER (WHERE started_at > NOW() - INTERVAL '24 hours')::text AS runs,
                COUNT(*) FILTER (WHERE status = 'failed' AND started_at > NOW() - INTERVAL '24 hours')::text AS failures,
                MAX(started_at) FILTER (WHERE status = 'ok') AS last_success_at
         FROM cron_runs
         GROUP BY job`
      )
    ]);

    const latestByJob = new Map(latest.rows.map((row) => [row.job, row]));
    const finishedByJob = new Map(latestFinished.rows.map((row) => [row.job, row]));
    const statsByJob = new Map(stats.rows.map((row) => [row.job, row]));

    const jobs = CRON_JOBS.map((job): CronJobHealth => {
      const last = latestByJob.get(job.name);
      const finished = finishedByJob.get(job.name);
      const stat = statsByJob.get(job.name);
      const lastRun: CronRunRecord | undefined = last
        ? {
            job: last.job,
            status: last.status,
            startedAt: last.started_at.toISOString(),
            finishedAt: last.finished_at?.toISOString(),
            durationMs: last.duration_ms ?? undefined,
            error: last.error ?? undefined
          }
        : undefined;
      const lastSuccessAt = stat?.last_success_at?.toISOString();
      return {
        job,
        lastRun,
        lastSuccessAt,
        runsLast24h: Number(stat?.runs ?? 0),
        failuresLast24h: Number(stat?.failures ?? 0),
        state: computeCronJobState({
          intervalMinutes: job.intervalMinutes,
          lastRun,
          lastFinishedRun: finished
            ? { status: finished.status, startedAt: finished.started_at.toISOString() }
            : undefined,
          lastSuccessAt
        })
      };
    });
    return { ok: true, jobs };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Cron jurnalı oxunmadı" };
  }
}
