/**
 * Elan siyahılarında plan prioriteti (VIP → Standart → Pulsuz) üçün ORDER BY ifadəsi.
 *
 * Plan müddəti (plan_expires_at) bitmiş elan pulsuz kimi sıralanır. Əvvəl VIP müddəti bitsə də
 * elan arxivlənənə qədər (+30 gün lütf müddəti) siyahının başında qalırdı.
 */
export function listingPlanPriorityOrderSql(alias: string): string {
  if (!/^[a-z_][a-z0-9_]*$/i.test(alias)) {
    throw new Error(`Invalid SQL alias: ${alias}`);
  }
  return (
    `CASE WHEN ${alias}.plan_expires_at IS NOT NULL AND ${alias}.plan_expires_at < NOW() THEN 3 ` +
    `ELSE CASE COALESCE(${alias}.plan_type, 'free') WHEN 'vip' THEN 1 WHEN 'standard' THEN 2 ELSE 3 END END`
  );
}
