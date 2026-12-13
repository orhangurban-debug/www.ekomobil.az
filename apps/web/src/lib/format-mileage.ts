/**
 * Vahid yürüş formatı: "120 000 km".
 * Minliklər bölünməyən boşluqla (U+00A0) ayrılır ki, sətir sonunda rəqəm qırılmasın
 * və nəticə serverdə də, brauzerdə də eyni olsun (toLocaleString lokaldan asılıdır).
 */
const NBSP = " ";

export function formatThousands(value: number): string {
  const safe = Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0;
  return String(safe).replace(/\B(?=(\d{3})+(?!\d))/g, NBSP);
}

export function formatMileageKm(value: number): string {
  return `${formatThousands(value)}${NBSP}km`;
}
