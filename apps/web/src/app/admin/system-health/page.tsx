import Link from "next/link";
import type { ReactNode } from "react";
import { requirePageRoles } from "@/lib/rbac";
import { getSystemHealthReport, type HealthLevel } from "@/server/system-health-store";
import type { CronJobHealthState } from "@/server/cron-run-store";

export const dynamic = "force-dynamic";

const LEVEL_STYLES: Record<HealthLevel, { badge: string; label: string; dot: string }> = {
  ok: { badge: "bg-emerald-100 text-emerald-700", label: "Sağlam", dot: "bg-emerald-500" },
  warn: { badge: "bg-amber-100 text-amber-800", label: "Diqqət", dot: "bg-amber-500" },
  fail: { badge: "bg-rose-100 text-rose-700", label: "Problem", dot: "bg-rose-500" }
};

const CRON_STATE_LABELS: Record<CronJobHealthState, { label: string; level: HealthLevel }> = {
  ok: { label: "Vaxtında", level: "ok" },
  failing: { label: "Son icra uğursuz", level: "fail" },
  overdue: { label: "Gecikir", level: "warn" },
  never_ran: { label: "Hələ icra olunmayıb", level: "warn" }
};

function LevelBadge({ level, label }: { level: HealthLevel; label?: string }) {
  const style = LEVEL_STYLES[level];
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${style.badge}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${style.dot}`} aria-hidden="true" />
      {label ?? style.label}
    </span>
  );
}

function Card({ title, level, children }: { title: string; level: HealthLevel; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h3 className="font-semibold text-slate-900">{title}</h3>
        <LevelBadge level={level} />
      </div>
      {children}
    </section>
  );
}

function Row({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-1.5 text-sm">
      <span className="text-slate-500">{label}</span>
      <span className="text-right font-medium text-slate-900">{value}</span>
    </div>
  );
}

const dateFormatter = new Intl.DateTimeFormat("az-AZ", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "Asia/Baku"
});

function formatDate(value?: string): string {
  if (!value) return "—";
  return dateFormatter.format(new Date(value));
}

function formatAgo(value?: string): string {
  if (!value) return "—";
  const minutes = Math.round((Date.now() - new Date(value).getTime()) / 60_000);
  if (minutes < 1) return "indicə";
  if (minutes < 60) return `${minutes} dəq əvvəl`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `${hours} saat əvvəl`;
  return `${Math.round(hours / 24)} gün əvvəl`;
}

export default async function AdminSystemHealthPage() {
  const auth = await requirePageRoles(["admin"]);
  if (!auth.ok) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
        Sistem sağlamlığı paneli yalnız adminlər üçündür.
      </div>
    );
  }

  const report = await getSystemHealthReport();
  const { database, crons, payments, sitemap, env, deployment } = report;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Sistem sağlamlığı</h2>
          <p className="mt-1 text-sm text-slate-500">
            Baza, cron işləri, ödəniş sistemi və sitemap-in canlı vəziyyəti. Yoxlanılıb: {formatDate(report.generatedAt)}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <LevelBadge level={report.overall} label={`Ümumi: ${LEVEL_STYLES[report.overall].label}`} />
          <Link href="/admin/system-health" className="btn-secondary px-4 py-2 text-sm">
            Yenilə
          </Link>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Baza gecikməsi</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">
            {database.latencyMs !== undefined ? `${database.latencyMs} ms` : "—"}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Cron xətaları (24 saat)</p>
          <p className={`mt-1 text-2xl font-bold ${report.errorsLast24h.cronFailures > 0 ? "text-rose-600" : "text-slate-900"}`}>
            {report.errorsLast24h.cronFailures}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Uğursuz ödənişlər (24 saat)</p>
          <p className={`mt-1 text-2xl font-bold ${report.errorsLast24h.failedPayments > 0 ? "text-amber-600" : "text-slate-900"}`}>
            {report.errorsLast24h.failedPayments}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">Sitemap URL-ləri</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">{sitemap.totalUrls}</p>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Verilənlər bazası" level={database.level}>
          {database.error ? (
            <p className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{database.error}</p>
          ) : (
            <>
              <Row label="Sorğu gecikməsi" value={`${database.latencyMs} ms`} />
              <Row label="Server vaxtı" value={formatDate(database.serverTime)} />
              {database.pool && (
                <Row
                  label="Bağlantı pool-u (bu instansiya)"
                  value={`${database.pool.total} cəmi · ${database.pool.idle} boş · ${database.pool.waiting} gözləyir`}
                />
              )}
            </>
          )}
        </Card>

        <Card title="Ödəniş sistemi (Kapital Bank)" level={payments.level}>
          <Row label="Rejim" value={payments.mode === "live" ? "Live" : payments.mode === "mock" ? "Mock (test)" : "Söndürülüb"} />
          <Row label="Gateway" value={payments.gatewayLabel} />
          <Row
            label="Hazırlıq"
            value={payments.productionReady ? "Production hazırdır" : payments.liveReady ? "Test/UAT hazırdır" : "Checkout hazır deyil"}
          />
          <Row
            label="Son 24 saat"
            value={`${payments.last24h.total} cəmi · ${payments.last24h.succeeded} uğurlu · ${payments.last24h.failed} uğursuz · ${payments.last24h.pending} gözləyir`}
          />
          <Row
            label="1 saatdan çox gözləyən"
            value={<span className={payments.stuckPending > 0 ? "text-amber-700" : undefined}>{payments.stuckPending}</span>}
          />
          {payments.issues.length > 0 && (
            <ul className="mt-3 list-disc space-y-1 rounded-xl bg-amber-50 p-3 pl-7 text-xs text-amber-800">
              {payments.issues.map((issue) => (
                <li key={issue}>{issue}</li>
              ))}
            </ul>
          )}
          <Link href="/admin/payments-readiness" className="mt-3 inline-flex text-sm font-semibold text-[#0891B2] hover:underline">
            Ödəniş hazırlığı səhifəsi
          </Link>
        </Card>
      </div>

      <Card title="Cron işləri" level={crons.level}>
        {crons.error ? (
          <p className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">Cron jurnalı oxunmadı: {crons.error}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead>
                <tr className="border-b border-slate-100 text-left text-xs uppercase tracking-wide text-slate-400">
                  <th className="py-2 pr-4 font-semibold">İş</th>
                  <th className="py-2 pr-4 font-semibold">Vəziyyət</th>
                  <th className="py-2 pr-4 font-semibold">Son icra</th>
                  <th className="py-2 pr-4 font-semibold">Son uğurlu</th>
                  <th className="py-2 pr-4 font-semibold">24 saat</th>
                </tr>
              </thead>
              <tbody>
                {crons.jobs.map((item) => {
                  const state = CRON_STATE_LABELS[item.state];
                  return (
                    <tr key={item.job.name} className="border-b border-slate-50 align-top">
                      <td className="py-2.5 pr-4">
                        <p className="font-medium text-slate-900">{item.job.label}</p>
                        <p className="font-mono text-xs text-slate-400">{item.job.schedule}</p>
                      </td>
                      <td className="py-2.5 pr-4">
                        <LevelBadge level={state.level} label={state.label} />
                        {item.lastRun?.status === "failed" && item.lastRun.error && (
                          <p className="mt-1 max-w-xs break-words text-xs text-rose-600">{item.lastRun.error}</p>
                        )}
                      </td>
                      <td className="py-2.5 pr-4 text-slate-600">
                        {formatAgo(item.lastRun?.startedAt)}
                        {item.lastRun?.durationMs !== undefined && (
                          <span className="block text-xs text-slate-400">{item.lastRun.durationMs} ms</span>
                        )}
                      </td>
                      <td className="py-2.5 pr-4 text-slate-600">{formatAgo(item.lastSuccessAt)}</td>
                      <td className="py-2.5 pr-4 text-slate-600">
                        {item.runsLast24h} icra
                        {item.failuresLast24h > 0 && (
                          <span className="block text-xs font-semibold text-rose-600">{item.failuresLast24h} xəta</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Sitemap" level={sitemap.level}>
          {sitemap.error ? (
            <p className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{sitemap.error}</p>
          ) : (
            <>
              <Row label="Cəmi URL" value={sitemap.totalUrls} />
              <Row
                label="Elan URL-ləri"
                value={`${sitemap.listingUrls}${sitemap.activeListingsInDb !== undefined ? ` / bazada ${sitemap.activeListingsInDb} aktiv` : ""}`}
              />
              <Row
                label="Salon URL-ləri"
                value={`${sitemap.dealerUrls}${sitemap.dealersInDb !== undefined ? ` / bazada ${sitemap.dealersInDb}` : ""}`}
              />
              <Row label="Yenilənmə" value={`ən çox ${Math.round(sitemap.revalidateSeconds / 60)} dəq köhnə`} />
            </>
          )}
          <a href="/sitemap.xml" target="_blank" rel="noreferrer" className="mt-3 inline-flex text-sm font-semibold text-[#0891B2] hover:underline">
            sitemap.xml-i aç
          </a>
        </Card>

        <Card title="Konfiqurasiya və deploy" level={env.some((flag) => flag.required && !flag.present) ? "fail" : "ok"}>
          {env.map((flag) => (
            <Row
              key={flag.key}
              label={flag.label}
              value={
                flag.present ? (
                  <span className="text-emerald-700">Təyin olunub</span>
                ) : (
                  <span className={flag.required ? "text-rose-600" : "text-slate-400"}>
                    {flag.required ? "Yoxdur (vacib)" : "Yoxdur"}
                  </span>
                )
              }
            />
          ))}
          <div className="mt-3 border-t border-slate-100 pt-3">
            <Row label="Mühit" value={deployment.env ?? "lokal"} />
            <Row label="Commit" value={deployment.commitSha ? `${deployment.commitSha} (${deployment.commitRef ?? "—"})` : "—"} />
            <Row label="Region" value={deployment.region ?? "—"} />
          </div>
          <p className="mt-3 text-xs text-slate-400">
            Runtime xətalarının tam siyahısı Vercel → Logs bölməsindədir. Secret dəyərləri burada heç vaxt göstərilmir.
          </p>
        </Card>
      </div>
    </div>
  );
}
