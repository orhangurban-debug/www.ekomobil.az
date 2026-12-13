import { getPgPool } from "@/lib/postgres";
import { getCronJobsHealth, type CronJobHealth } from "@/server/cron-run-store";
import { getPaymentIntegrationReadiness, listBankPaymentOrders } from "@/server/payment-readiness-store";

/**
 * Admin "Sistem sağlamlığı" paneli üçün məlumat toplayır. Heç bir secret dəyəri qaytarılmır —
 * yalnız "təyin olunub / yoxdur" bayraqları.
 */

export type HealthLevel = "ok" | "warn" | "fail";

export interface DatabaseHealth {
  level: HealthLevel;
  latencyMs?: number;
  serverTime?: string;
  pool?: { total: number; idle: number; waiting: number };
  error?: string;
}

export interface PaymentHealth {
  level: HealthLevel;
  mode: "disabled" | "mock" | "live";
  liveReady: boolean;
  productionReady: boolean;
  gatewayLabel: string;
  issues: string[];
  last24h: { total: number; succeeded: number; failed: number; pending: number };
  stuckPending: number;
}

export interface SitemapHealth {
  level: HealthLevel;
  totalUrls: number;
  listingUrls: number;
  dealerUrls: number;
  activeListingsInDb?: number;
  dealersInDb?: number;
  revalidateSeconds: number;
  error?: string;
}

export interface EnvFlag {
  key: string;
  label: string;
  present: boolean;
  required: boolean;
}

export interface SystemHealthReport {
  generatedAt: string;
  overall: HealthLevel;
  database: DatabaseHealth;
  crons: { level: HealthLevel; jobs: CronJobHealth[]; error?: string };
  payments: PaymentHealth;
  sitemap: SitemapHealth;
  errorsLast24h: { cronFailures: number; failedPayments: number };
  env: EnvFlag[];
  deployment: { env?: string; commitSha?: string; commitRef?: string; region?: string };
}

const PENDING_STATUSES = new Set(["pending", "redirect_ready", "created", "processing"]);
const FAILED_STATUSES = new Set(["failed"]);
const SUCCESS_STATUSES = new Set(["succeeded", "held", "returned", "forfeited"]);

export function worstLevel(levels: HealthLevel[]): HealthLevel {
  if (levels.includes("fail")) return "fail";
  if (levels.includes("warn")) return "warn";
  return "ok";
}

async function checkDatabase(): Promise<DatabaseHealth> {
  const started = Date.now();
  try {
    const pool = getPgPool();
    const result = await pool.query<{ now: Date }>("SELECT NOW() AS now");
    const latencyMs = Date.now() - started;
    return {
      level: latencyMs > 1500 ? "warn" : "ok",
      latencyMs,
      serverTime: result.rows[0]?.now?.toISOString(),
      pool: { total: pool.totalCount, idle: pool.idleCount, waiting: pool.waitingCount }
    };
  } catch (error) {
    return { level: "fail", error: error instanceof Error ? error.message : "DB əlçatmazdır" };
  }
}

export function summarizePayments(
  orders: Array<{ status: string; createdAt: string }>,
  now: Date = new Date()
): PaymentHealth["last24h"] & { stuckPending: number } {
  const dayAgo = now.getTime() - 24 * 60 * 60 * 1000;
  const hourAgo = now.getTime() - 60 * 60 * 1000;
  const summary = { total: 0, succeeded: 0, failed: 0, pending: 0, stuckPending: 0 };
  for (const order of orders) {
    const created = new Date(order.createdAt).getTime();
    const status = order.status.toLowerCase();
    if (created >= dayAgo) {
      summary.total += 1;
      if (SUCCESS_STATUSES.has(status)) summary.succeeded += 1;
      else if (FAILED_STATUSES.has(status)) summary.failed += 1;
      else if (PENDING_STATUSES.has(status)) summary.pending += 1;
    }
    // 1 saatdan çox "gözləmədə" qalan, amma 24 saatdan təzə ödəniş — callback çatmamış ola bilər.
    if (PENDING_STATUSES.has(status) && created < hourAgo && created >= dayAgo) {
      summary.stuckPending += 1;
    }
  }
  return summary;
}

async function checkPayments(): Promise<PaymentHealth> {
  const readiness = getPaymentIntegrationReadiness();
  const orders = await listBankPaymentOrders(200);
  const { stuckPending, ...last24h } = summarizePayments(orders);
  let level: HealthLevel = "ok";
  if (readiness.mode !== "live") level = "warn";
  else if (!readiness.liveReady) level = "fail";
  if (stuckPending > 0 || last24h.failed > 0) level = worstLevel([level, "warn"]);
  return {
    level,
    mode: readiness.mode,
    liveReady: readiness.liveReady,
    productionReady: readiness.productionReady,
    gatewayLabel: readiness.gatewayLabel,
    issues: readiness.liveReadinessIssues,
    last24h,
    stuckPending
  };
}

async function checkSitemap(): Promise<SitemapHealth> {
  // sitemap.ts-in özünü çağırırıq ki, panel saytın real qaytardığını göstərsin.
  const { default: sitemap, revalidate } = await import("@/app/sitemap");
  try {
    const urls = await sitemap();
    const listingUrls = urls.filter((u) => u.url.includes("/listings/")).length;
    const dealerUrls = urls.filter((u) => u.url.includes("/dealers/")).length;
    let activeListingsInDb: number | undefined;
    let dealersInDb: number | undefined;
    try {
      const counts = await getPgPool().query<{ listings: string; dealers: string }>(
        `SELECT (SELECT COUNT(*) FROM listings WHERE status = 'active')::text AS listings,
                (SELECT COUNT(*) FROM dealer_profiles)::text AS dealers`
      );
      activeListingsInDb = Number(counts.rows[0]?.listings ?? 0);
      dealersInDb = Number(counts.rows[0]?.dealers ?? 0);
    } catch {
      // DB səviyyəsi ayrıca göstərilir
    }
    const mismatch =
      (activeListingsInDb !== undefined && Math.min(activeListingsInDb, 5000) !== listingUrls) ||
      (dealersInDb !== undefined && Math.min(dealersInDb, 2000) !== dealerUrls);
    return {
      level: mismatch ? "warn" : "ok",
      totalUrls: urls.length,
      listingUrls,
      dealerUrls,
      activeListingsInDb,
      dealersInDb,
      revalidateSeconds: revalidate
    };
  } catch (error) {
    return {
      level: "fail",
      totalUrls: 0,
      listingUrls: 0,
      dealerUrls: 0,
      revalidateSeconds: revalidate,
      error: error instanceof Error ? error.message : "Sitemap yaradılmadı"
    };
  }
}

function envFlags(): EnvFlag[] {
  const has = (key: string) => Boolean(process.env[key]?.trim());
  return [
    { key: "DATABASE_URL", label: "Verilənlər bazası", present: has("DATABASE_URL"), required: true },
    { key: "AUTH_SECRET", label: "Sessiya imzası", present: has("AUTH_SECRET"), required: true },
    { key: "CRON_SECRET", label: "Cron icazəsi", present: has("CRON_SECRET"), required: true },
    { key: "NEXT_PUBLIC_APP_URL", label: "Sayt ünvanı", present: has("NEXT_PUBLIC_APP_URL"), required: true },
    { key: "KAPITAL_BANK_SECRET", label: "Kapital Bank secret", present: has("KAPITAL_BANK_SECRET"), required: false },
    { key: "RESEND_API_KEY", label: "E-poçt (Resend)", present: has("RESEND_API_KEY"), required: false },
    { key: "BLOB_READ_WRITE_TOKEN", label: "Fayl yaddaşı (Blob)", present: has("BLOB_READ_WRITE_TOKEN"), required: false }
  ];
}

export async function getSystemHealthReport(): Promise<SystemHealthReport> {
  const [database, cronResult, payments, sitemap] = await Promise.all([
    checkDatabase(),
    getCronJobsHealth(),
    checkPayments().catch(
      (error): PaymentHealth => ({
        level: "fail",
        mode: "disabled",
        liveReady: false,
        productionReady: false,
        gatewayLabel: "—",
        issues: [error instanceof Error ? error.message : "Ödəniş məlumatı oxunmadı"],
        last24h: { total: 0, succeeded: 0, failed: 0, pending: 0 },
        stuckPending: 0
      })
    ),
    checkSitemap()
  ]);

  const crons = cronResult.ok
    ? {
        level: worstLevel(
          cronResult.jobs.map((job) =>
            job.state === "failing" ? "fail" : job.state === "ok" ? "ok" : "warn"
          )
        ),
        jobs: cronResult.jobs
      }
    : { level: "fail" as const, jobs: [], error: cronResult.error };

  const env = envFlags();
  const envLevel: HealthLevel = env.some((flag) => flag.required && !flag.present) ? "fail" : "ok";

  return {
    generatedAt: new Date().toISOString(),
    overall: worstLevel([database.level, crons.level, payments.level, sitemap.level, envLevel]),
    database,
    crons,
    payments,
    sitemap,
    errorsLast24h: {
      cronFailures: crons.jobs.reduce((sum, job) => sum + job.failuresLast24h, 0),
      failedPayments: payments.last24h.failed
    },
    env,
    deployment: {
      env: process.env.VERCEL_ENV,
      commitSha: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7),
      commitRef: process.env.VERCEL_GIT_COMMIT_REF,
      region: process.env.VERCEL_REGION
    }
  };
}
