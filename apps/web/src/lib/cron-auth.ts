/**
 * Vercel Cron sorğularının icazə yoxlaması — bütün /api/cron/* route-ları üçün vahid mənbə.
 * Vercel Cron `Authorization: Bearer $CRON_SECRET` başlığı göndərir.
 */

export function isCronSecretMissingInProduction(): boolean {
  return process.env.NODE_ENV === "production" && !process.env.CRON_SECRET?.trim();
}

export function isAuthorizedCronRequest(req: Request): boolean {
  const configuredSecret = process.env.CRON_SECRET?.trim();
  // Lokal inkişafda secret olmadan əl ilə işə salmağa icazə verilir; production-da yox.
  if (!configuredSecret) return process.env.NODE_ENV !== "production";
  const authHeader = req.headers.get("authorization")?.trim() ?? "";
  return authHeader === `Bearer ${configuredSecret}`;
}
