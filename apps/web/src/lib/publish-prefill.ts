/** "Maşınım neçəyə gedər?" nəticəsindən elan formuna ötürülən sahələr. */
export interface PublishPrefill {
  make?: string;
  model?: string;
  year?: number;
  mileageKm?: number;
  priceAzn?: number;
}

const MAX_TEXT = 60;

function num(value: unknown, min: number, max: number): number | undefined {
  if (typeof value !== "string" || value.trim() === "") return undefined;
  const n = Math.round(Number(value));
  return Number.isFinite(n) && n >= min && n <= max ? n : undefined;
}

function text(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const t = value.trim().slice(0, MAX_TEXT);
  return t || undefined;
}

export function parsePublishPrefill(params: Record<string, string | string[] | undefined>): PublishPrefill {
  return {
    make: text(params.make),
    model: text(params.model),
    year: num(params.year, 1950, new Date().getFullYear() + 1),
    mileageKm: num(params.mileage, 0, 2_000_000),
    priceAzn: num(params.price, 1, 10_000_000)
  };
}

export function publishPrefillQuery(p: PublishPrefill): string {
  const q = new URLSearchParams();
  if (p.make) q.set("make", p.make);
  if (p.model) q.set("model", p.model);
  if (p.year) q.set("year", String(p.year));
  if (p.mileageKm !== undefined) q.set("mileage", String(p.mileageKm));
  if (p.priceAzn) q.set("price", String(p.priceAzn));
  return q.toString();
}
