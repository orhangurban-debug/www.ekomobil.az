import { timingSafeEqual } from "node:crypto";
import { config } from "./config";

export const INTERNAL_SECRET_HEADER = "x-auction-internal-secret";

/**
 * Daxili (web → auction-api) sorğuların yoxlanışı. Production-da secret məcburidir
 * (config.ts başlanğıcda yoxlayır). Secret təyin olunmayıbsa yalnız dev-də buraxılır.
 */
export function isInternalRequestAuthorized(headerValue: string | string[] | undefined): boolean {
  const secret = config.internalSecret;
  if (!secret) {
    return config.env !== "production";
  }
  const provided = Array.isArray(headerValue) ? headerValue[0] : headerValue;
  if (!provided) return false;
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(secret, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}
