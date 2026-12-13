import { getPgPool } from "@/lib/postgres";

/**
 * Sessiya tokenləri imzalı və stateless-dir (12 saat). Bu modul tokeni bazadakı istifadəçi
 * vəziyyəti ilə tutuşdurur ki, aşağıdakı hallarda sessiya dərhal etibarsız olsun:
 *  - hesab dayandırılıb / silinib (user_account_status ≠ active və ya istifadəçi yoxdur)
 *  - rol dəyişib (məs. admin → viewer; token köhnə rolu daşıyır)
 *  - admin "bütün sessiyaları bitir" edib (users.sessions_revoked_at > token iat)
 *
 * Nəticə hər istifadəçi üçün qısa müddət (30 san) prosesdə keşlənir. Baza əlçatmaz olduqda
 * sessiya qəbul edilir (fail-open): DB qırılması bütün istifadəçiləri çıxarmamalıdır.
 */

export interface SessionUserDbState {
  exists: boolean;
  role?: string;
  accountStatus?: string;
  sessionsRevokedAt?: number; // epoch ms
}

const CACHE_TTL_MS = 30_000;
const globalForSessions = globalThis as unknown as {
  ekomobilSessionStateCache?: Map<string, { state: SessionUserDbState; fetchedAt: number }>;
};

function getCache(): Map<string, { state: SessionUserDbState; fetchedAt: number }> {
  if (!globalForSessions.ekomobilSessionStateCache) {
    globalForSessions.ekomobilSessionStateCache = new Map();
  }
  return globalForSessions.ekomobilSessionStateCache;
}

let revocationColumnEnsured = false;
let revocationColumnMissing = false;

async function ensureRevocationColumn(): Promise<void> {
  if (revocationColumnEnsured) return;
  // Yalnız nadir admin əməliyyatında çağırılır (revokeUserSessions).
  // Mənbə: scripts/migrations/071_cron_runs_and_session_revocation.sql
  await getPgPool().query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS sessions_revoked_at TIMESTAMPTZ`);
  revocationColumnEnsured = true;
  revocationColumnMissing = false;
}

async function loadSessionUserState(userId: string): Promise<SessionUserDbState> {
  type Row = { role: string; user_account_status: string | null; sessions_revoked_at?: Date | null };
  const pool = getPgPool();
  // Hər sorğuda ALTER TABLE etmirik (users cədvəlinə kilid). Sütun hələ yoxdursa (miqrasiya
  // 071 işlədilməyib) onsuz oxuyuruq; sütunu ilk "sessiyaları bitir" əməliyyatı yaradır.
  if (!revocationColumnMissing) {
    try {
      const result = await pool.query<Row>(
        `SELECT role, user_account_status, sessions_revoked_at FROM users WHERE id = $1 LIMIT 1`,
        [userId]
      );
      return toState(result.rows[0]);
    } catch (error) {
      if ((error as { code?: string } | undefined)?.code !== "42703") throw error;
      revocationColumnMissing = true;
    }
  }
  const result = await pool.query<Row>(
    `SELECT role, user_account_status FROM users WHERE id = $1 LIMIT 1`,
    [userId]
  );
  return toState(result.rows[0]);
}

function toState(row?: { role: string; user_account_status: string | null; sessions_revoked_at?: Date | null }): SessionUserDbState {
  if (!row) return { exists: false };
  return {
    exists: true,
    role: row.role,
    accountStatus: row.user_account_status ?? "active",
    sessionsRevokedAt: row.sessions_revoked_at ? row.sessions_revoked_at.getTime() : undefined
  };
}

/** Saf qərar funksiyası — test olunur. */
export function isSessionValidForDbState(input: {
  tokenRole: string;
  issuedAtMs: number;
  state: SessionUserDbState;
}): boolean {
  const { state } = input;
  if (!state.exists) return false;
  if ((state.accountStatus ?? "active") !== "active") return false;
  if (state.role && state.role !== input.tokenRole) return false;
  if (state.sessionsRevokedAt !== undefined && input.issuedAtMs < state.sessionsRevokedAt) return false;
  return true;
}

let warnedDbFailure = false;

export async function isSessionStillValid(input: {
  userId: string;
  tokenRole: string;
  issuedAtMs: number;
}): Promise<boolean> {
  const cache = getCache();
  const cached = cache.get(input.userId);
  let state: SessionUserDbState;
  if (cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
    state = cached.state;
  } else {
    try {
      state = await loadSessionUserState(input.userId);
      cache.set(input.userId, { state, fetchedAt: Date.now() });
      if (cache.size > 5000) {
        const oldestKey = cache.keys().next().value;
        if (oldestKey) cache.delete(oldestKey);
      }
    } catch (error) {
      if (!warnedDbFailure) {
        warnedDbFailure = true;
        console.error("[session] revocation check failed, accepting session (fail-open):", error);
      }
      return true;
    }
  }
  return isSessionValidForDbState({ tokenRole: input.tokenRole, issuedAtMs: input.issuedAtMs, state });
}

/** İstifadəçinin bütün aktiv sessiyalarını etibarsız edir (bütün cihazlardan çıxış). */
export async function revokeUserSessions(userId: string): Promise<boolean> {
  await ensureRevocationColumn();
  const result = await getPgPool().query(
    `UPDATE users SET sessions_revoked_at = NOW() WHERE id = $1`,
    [userId]
  );
  getCache().delete(userId);
  return (result.rowCount ?? 0) > 0;
}

/** Status/rol dəyişəndə keşi dərhal təmizləmək üçün. */
export function invalidateSessionStateCache(userId: string): void {
  getCache().delete(userId);
}
