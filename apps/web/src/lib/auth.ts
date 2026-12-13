import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { authenticateUserFromStore, isActiveAccountStatus } from "@/server/user-store";
import { isSessionStillValid } from "@/server/session-revocation-store";

export type UserRole = "admin" | "support" | "dealer" | "viewer";

export interface SessionUser {
  id: string;
  email: string;
  role: UserRole;
}

export type AuthOutcome =
  | { ok: true; user: SessionUser }
  | { ok: false; reason: "invalid" | "blocked" };

const SESSION_COOKIE_NAME = "ekomobil_session";
const SESSION_TTL_SECONDS = 60 * 60 * 12;

function getSecret(): string {
  const secret = process.env.AUTH_SECRET;
  if (!secret && process.env.NODE_ENV === "production") {
    throw new Error("AUTH_SECRET təyin olunmalıdır. Production üçün .env faylında AUTH_SECRET əlavə edin.");
  }
  return secret || "dev-only-secret-change-me";
}

function sign(raw: string): string {
  return createHmac("sha256", getSecret()).update(raw).digest("hex");
}

function toBase64Url(input: string): string {
  return Buffer.from(input, "utf8").toString("base64url");
}

function fromBase64Url(input: string): string {
  return Buffer.from(input, "base64url").toString("utf8");
}

/**
 * `scripts/seed-test-data.mjs` hesabları `@ekomobil.test` domenindədir və parolu repoda
 * açıq yazılıb (seed.admin admin roludur). Production-da bu hesablar heç vaxt daxil ola
 * və ya sessiya istifadə edə bilməz — DB-dən silinənə qədər əlavə qoruma.
 */
export function isBlockedTestAccountEmail(email: string | null | undefined): boolean {
  if (process.env.NODE_ENV !== "production") return false;
  return typeof email === "string" && email.trim().toLowerCase().endsWith("@ekomobil.test");
}

export async function authenticateUser(email: string, password: string): Promise<AuthOutcome> {
  if (isBlockedTestAccountEmail(email)) return { ok: false, reason: "invalid" };
  const user = await authenticateUserFromStore(email, password);
  if (!user) return { ok: false, reason: "invalid" };
  if (!isActiveAccountStatus(user.accountStatus)) {
    return { ok: false, reason: "blocked" };
  }
  return { ok: true, user: { id: user.id, email: user.email, role: user.role } };
}

export function createSessionToken(user: SessionUser): string {
  const payload = {
    user,
    exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS,
    // Sessiyanın verildiyi an (ms) — admin "bütün sessiyaları bitir" etdikdə müqayisə üçün.
    iatMs: Date.now()
  };
  const encodedPayload = toBase64Url(JSON.stringify(payload));
  const signature = sign(encodedPayload);
  return `${encodedPayload}.${signature}`;
}

interface VerifiedSessionToken {
  user: SessionUser;
  issuedAtMs: number;
}

function decodeSessionToken(token: string): VerifiedSessionToken | null {
  const [encodedPayload, receivedSig] = token.split(".");
  if (!encodedPayload || !receivedSig) return null;

  const expectedSig = sign(encodedPayload);
  if (receivedSig.length !== expectedSig.length) return null;
  const validSig = timingSafeEqual(Buffer.from(receivedSig), Buffer.from(expectedSig));
  if (!validSig) return null;

  let parsed: { user: SessionUser; exp: number; iatMs?: number };
  try {
    parsed = JSON.parse(fromBase64Url(encodedPayload)) as {
      user: SessionUser;
      exp: number;
      iatMs?: number;
    };
  } catch {
    return null;
  }

  if (parsed.exp < Math.floor(Date.now() / 1000)) return null;
  if (isBlockedTestAccountEmail(parsed.user?.email)) return null;
  // Köhnə tokenlərdə iatMs yoxdur — exp-dən hesablanır.
  const issuedAtMs =
    typeof parsed.iatMs === "number" ? parsed.iatMs : (parsed.exp - SESSION_TTL_SECONDS) * 1000;
  return { user: parsed.user, issuedAtMs };
}

/**
 * Yalnız imza və müddəti yoxlayır (sinxron, DB-siz). Sorğu icazələri üçün
 * `verifySessionTokenWithRevocation` istifadə edin — o, dayandırılmış hesabları, dəyişmiş
 * rolu və ləğv edilmiş sessiyaları da rədd edir.
 */
export function verifySessionToken(token: string): SessionUser | null {
  return decodeSessionToken(token)?.user ?? null;
}

export async function verifySessionTokenWithRevocation(token: string): Promise<SessionUser | null> {
  const decoded = decodeSessionToken(token);
  if (!decoded) return null;
  const valid = await isSessionStillValid({
    userId: decoded.user.id,
    tokenRole: decoded.user.role,
    issuedAtMs: decoded.issuedAtMs
  });
  return valid ? decoded.user : null;
}

export async function getServerSessionUser(): Promise<SessionUser | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;
  return verifySessionTokenWithRevocation(token);
}

export function getSessionCookieName(): string {
  return SESSION_COOKIE_NAME;
}

export function getSessionMaxAgeSeconds(): number {
  return SESSION_TTL_SECONDS;
}

/**
 * Production-da sessiya cookie-si üçün ümumi domen (`.ekomobil.az`) qaytarır ki,
 * apex və www subdomenləri arasında sessiya tutarlı olsun. Bütün cookie set/clear
 * əməliyyatları (email login, Google OAuth, logout) eyni domendən istifadə etməlidir —
 * əks halda Google ilə daxil olan istifadəçinin logout-u işləmir.
 */
export function getSessionCookieDomain(): string | undefined {
  if (process.env.NODE_ENV !== "production") return undefined;
  const appUrl = process.env.NEXT_PUBLIC_APP_URL;
  if (!appUrl) return undefined;
  try {
    const hostname = new URL(appUrl).hostname.replace(/^www\./, "");
    if (!hostname || hostname === "localhost") return undefined;
    return `.${hostname}`;
  } catch {
    return undefined;
  }
}

interface SessionCookieMutationOptions {
  httpOnly: true;
  secure: boolean;
  sameSite: "lax";
  path: "/";
  maxAge: number;
  domain?: string;
}

/** Sessiya cookie-si üçün standart set/clear parametrləri (domenlə birlikdə). */
export function getSessionCookieOptions(maxAgeSeconds: number): SessionCookieMutationOptions {
  const domain = getSessionCookieDomain();
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: maxAgeSeconds,
    ...(domain ? { domain } : {})
  };
}
