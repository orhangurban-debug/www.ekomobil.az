import { randomInt, randomUUID, scryptSync, timingSafeEqual } from "node:crypto";
import { getPgPool } from "@/lib/postgres";
import { isOtpPlaintextExposureAllowed } from "@/lib/phone-otp-config";
import { deliverPhoneOtp } from "@/server/phone-otp-delivery";
import { ensureSeedData, createUuidLikeId } from "@/server/bootstrap-seed";
import { parseBranchesFromDb, stripLegacyBranchNote } from "@/lib/business-branches";

export type UserAccountStatus = "active" | "suspended" | "banned" | string;

export interface UserRecord {
  id: string;
  email: string;
  role: "admin" | "support" | "dealer" | "viewer";
  emailVerified: boolean;
  phone?: string;
  accountStatus: UserAccountStatus;
}

export interface UserProfileRecord {
  userId: string;
  fullName?: string;
  city?: string;
  avatarUrl?: string;
  bio?: string;
  storeName?: string;
  storeLogoUrl?: string;
  storeCoverUrl?: string;
  storeDescription?: string;
  storeWhatsappPhone?: string;
  storeWebsiteUrl?: string;
  storeAddress?: string;
  storeMapUrl?: string;
  storeBranches?: import("@/lib/business-branches").BusinessProfileBranch[];
  storeWorkingHours?: string;
  showStoreWhatsapp?: boolean;
  showStoreWebsite?: boolean;
}

export interface GoogleOAuthIdentity {
  providerUserId: string;
  email: string;
  fullName?: string;
  avatarUrl?: string;
}

interface PhoneOtpChallengeRow {
  id: string;
  phone_normalized: string;
  otp_code: string;
  attempts: number;
  expires_at: Date;
  consumed_at: Date | null;
}

function mapUser(row: {
  id: string;
  email: string;
  role: string;
  email_verified: boolean;
  phone: string | null;
  user_account_status?: string | null;
}): UserRecord {
  return {
    id: row.id,
    email: row.email,
    role: row.role as UserRecord["role"],
    emailVerified: row.email_verified,
    phone: row.phone ?? undefined,
    accountStatus: (row.user_account_status ?? "active") as UserAccountStatus
  };
}

/** Aktiv olmayan hesab statusları — giriş və həssas əməliyyatlar bloklanır. */
export function isActiveAccountStatus(status: string | null | undefined): boolean {
  // "review" is not fully active — users under review cannot publish listings
  const s = status ?? "active";
  return s === "active";
}

export function isAnonymizedDeletedEmail(email: string | null | undefined): boolean {
  return Boolean(email?.includes("@anonymized.ekomobil.local"));
}

/**
 * İstifadəçinin cari hesab statusunu birbaşa bazadan oxuyur.
 * Ban/suspend-in dərhal tətbiqi üçün həssas əməliyyatlarda (elan, OAuth) istifadə olunur.
 * Baza əlçatmaz olarsa fail-closed davranır (`banned` qaytarır).
 */
export async function getUserAccountStatus(userId: string): Promise<UserAccountStatus> {
  try {
    const pool = getPgPool();
    const result = await pool.query<{ user_account_status: string }>(
      `SELECT user_account_status FROM users WHERE id = $1 LIMIT 1`,
      [userId]
    );
    return (result.rows[0]?.user_account_status ?? "banned") as UserAccountStatus;
  } catch {
    return "banned";
  }
}

export function hashPassword(password: string): string {
  const salt = randomUUID();
  return `${salt}:${scryptSync(password, salt, 64).toString("hex")}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, hashed] = stored.split(":");
  if (!salt || !hashed) return false;
  const candidate = scryptSync(password, salt, 64).toString("hex");
  return timingSafeEqual(Buffer.from(candidate, "hex"), Buffer.from(hashed, "hex"));
}

export async function authenticateUserFromStore(email: string, password: string): Promise<UserRecord | null> {
  try {
    await ensureSeedData();
    const pool = getPgPool();
    const result = await pool.query<{
      id: string;
      email: string;
      role: string;
      email_verified: boolean;
      phone: string | null;
      password_hash: string;
      user_account_status: string;
    }>(
      `
        SELECT id, email, role, email_verified, phone, password_hash, user_account_status
        FROM users
        WHERE email = $1
        LIMIT 1
      `,
      [email]
    );
    const row = result.rows[0];
    if (!row || !verifyPassword(password, row.password_hash)) return null;
    return mapUser(row);
  } catch {
    return null;
  }
}

export async function createUserAccount(input: {
  email: string;
  password: string;
  role?: UserRecord["role"];
  fullName?: string;
  city?: string;
  phone?: string;
  phoneNormalized?: string;
  phoneVerified?: boolean;
}): Promise<UserRecord> {
  await ensureSeedData();
  const pool = getPgPool();
  const client = await pool.connect();
  const userId = createUuidLikeId();

  try {
    await client.query("BEGIN");
    const created = await client.query<{
      id: string;
      email: string;
      role: string;
      email_verified: boolean;
      phone: string | null;
    }>(
      `
        INSERT INTO users (id, email, password_hash, role, email_verified, phone, phone_verified, phone_normalized)
        VALUES ($1, $2, $3, $4, false, $5, $6, $7)
        RETURNING id, email, role, email_verified, phone
      `,
      [
        userId,
        input.email,
        hashPassword(input.password),
        input.role ?? "viewer",
        input.phone ?? null,
        input.phoneVerified === true,
        input.phoneNormalized ?? null
      ]
    );

    await client.query(
      `
        INSERT INTO user_profiles (user_id, full_name, city)
        VALUES ($1, $2, $3)
      `,
      [userId, input.fullName ?? null, input.city ?? null]
    );

    await client.query("COMMIT");
    return mapUser(created.rows[0]);
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export function normalizePhoneNumber(input: string): string {
  const trimmed = input.trim();
  const digits = trimmed.replace(/\D/g, "");
  if (!digits) return "";
  if (trimmed.startsWith("+")) return `+${digits}`;
  if (digits.startsWith("00")) return `+${digits.slice(2)}`;
  if (digits.startsWith("994")) return `+${digits}`;
  return `+994${digits.startsWith("0") ? digits.slice(1) : digits}`;
}

function createOtpCode(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, "0");
}

export async function createPhoneOtpChallenge(input: {
  phoneNormalized: string;
  fallbackEmail?: string;
}): Promise<{
  challengeId: string;
  expiresAt: string;
  codeForDev?: string;
  deliveryChannel?: "sms" | "email";
  deliveryDestination?: string;
}> {
  await ensureSeedData();
  const challengeId = randomUUID();
  const code = createOtpCode();
  const pool = getPgPool();
  const result = await pool.query<{ expires_at: Date }>(
    `
      INSERT INTO phone_otp_challenges (id, phone_normalized, otp_code, expires_at)
      VALUES ($1, $2, $3, NOW() + INTERVAL '10 minutes')
      RETURNING expires_at
    `,
    [challengeId, input.phoneNormalized, code]
  );

  let deliveryChannel: "sms" | "email" | undefined;
  let deliveryDestination: string | undefined;
  if (!isOtpPlaintextExposureAllowed()) {
    const delivery = await deliverPhoneOtp({
      phoneNormalized: input.phoneNormalized,
      code,
      fallbackEmail: input.fallbackEmail
    });
    deliveryChannel = delivery.channel;
    deliveryDestination = delivery.destinationMasked;
  }

  return {
    challengeId,
    expiresAt: result.rows[0]?.expires_at?.toISOString() ?? new Date(Date.now() + 10 * 60 * 1000).toISOString(),
    codeForDev: isOtpPlaintextExposureAllowed() ? code : undefined,
    deliveryChannel,
    deliveryDestination
  };
}

export async function consumePhoneOtpChallenge(input: {
  challengeId: string;
  phoneNormalized: string;
  otpCode: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  await ensureSeedData();
  const pool = getPgPool();
  const challengeResult = await pool.query<PhoneOtpChallengeRow>(
    `
      SELECT id, phone_normalized, otp_code, attempts, expires_at, consumed_at
      FROM phone_otp_challenges
      WHERE id = $1
      LIMIT 1
    `,
    [input.challengeId]
  );
  const challenge = challengeResult.rows[0];
  if (!challenge) return { ok: false, error: "Telefon təsdiqi tapılmadı." };
  if (challenge.consumed_at) return { ok: false, error: "Telefon təsdiq kodu artıq istifadə olunub." };
  if (challenge.phone_normalized !== input.phoneNormalized) return { ok: false, error: "Telefon nömrəsi uyğun gəlmir." };
  if (challenge.expires_at.getTime() < Date.now()) return { ok: false, error: "Telefon təsdiq kodunun müddəti bitib." };
  if (challenge.attempts >= 5) return { ok: false, error: "Çox səhv cəhd edildi. Yeni kod istəyin." };

  if (challenge.otp_code !== input.otpCode.trim()) {
    await pool.query(`UPDATE phone_otp_challenges SET attempts = attempts + 1, updated_at = NOW() WHERE id = $1`, [
      challenge.id
    ]);
    return { ok: false, error: "Təsdiq kodu yanlışdır." };
  }

  await pool.query(
    `UPDATE phone_otp_challenges SET consumed_at = NOW(), verified_at = NOW(), updated_at = NOW() WHERE id = $1`,
    [challenge.id]
  );
  return { ok: true };
}

export async function isPhoneAlreadyUsed(phoneNormalized: string, excludeUserId?: string): Promise<boolean> {
  await ensureSeedData();
  const pool = getPgPool();
  const result = await pool.query<{ exists: number }>(
    excludeUserId
      ? `
          SELECT 1 as exists
          FROM users
          WHERE phone_normalized = $1 AND id <> $2
          LIMIT 1
        `
      : `
          SELECT 1 as exists
          FROM users
          WHERE phone_normalized = $1
          LIMIT 1
        `,
    excludeUserId ? [phoneNormalized, excludeUserId] : [phoneNormalized]
  );
  return (result.rowCount ?? 0) > 0;
}

export async function setPhoneForUser(input: {
  userId: string;
  phone: string;
  phoneNormalized: string;
  verified?: boolean;
}): Promise<void> {
  await ensureSeedData();
  const pool = getPgPool();
  await pool.query(
    `
      UPDATE users
      SET phone = $2,
          phone_normalized = $3,
          phone_verified = $4
      WHERE id = $1
    `,
    [input.userId, input.phone, input.phoneNormalized, input.verified === true]
  );
}

export async function setVerifiedPhoneForUser(input: {
  userId: string;
  phone: string;
  phoneNormalized: string;
}): Promise<void> {
  await setPhoneForUser({ ...input, verified: true });
}

export async function upsertUserFromGoogle(input: GoogleOAuthIdentity): Promise<UserRecord> {
  await ensureSeedData();
  const pool = getPgPool();
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const linked = await client.query<{
      id: string;
      email: string;
      role: string;
      email_verified: boolean;
      phone: string | null;
      user_account_status: string;
    }>(
      `
        SELECT u.id, u.email, u.role, u.email_verified, u.phone, u.user_account_status
        FROM user_oauth_accounts oa
        JOIN users u ON u.id = oa.user_id
        WHERE oa.provider = 'google' AND oa.provider_user_id = $1
        LIMIT 1
      `,
      [input.providerUserId]
    );
    if (linked.rows[0]) {
      await client.query(
        `UPDATE user_oauth_accounts SET last_login_at = NOW(), email_at_provider = $2
         WHERE provider = 'google' AND provider_user_id = $1`,
        [input.providerUserId, input.email]
      );
      await client.query(
        `UPDATE users SET email_verified = true WHERE id = $1`,
        [linked.rows[0].id]
      );
      const refreshed = await client.query<{
        id: string;
        email: string;
        role: string;
        email_verified: boolean;
        phone: string | null;
        user_account_status: string;
      }>(
        `SELECT id, email, role, email_verified, phone, user_account_status FROM users WHERE id = $1 LIMIT 1`,
        [linked.rows[0].id]
      );
      await client.query("COMMIT");
      return mapUser(refreshed.rows[0] ?? { ...linked.rows[0], email_verified: true });
    }

    const existing = await client.query<{
      id: string;
      email: string;
      role: string;
      email_verified: boolean;
      phone: string | null;
      user_account_status: string;
    }>(
      `SELECT id, email, role, email_verified, phone, user_account_status FROM users WHERE email = $1 LIMIT 1`,
      [input.email]
    );

    let user = existing.rows[0];

    if (!user) {
      const userId = createUuidLikeId();
      const randomPassword = randomUUID();
      const created = await client.query<{
        id: string;
        email: string;
        role: string;
        email_verified: boolean;
        phone: string | null;
        user_account_status: string;
      }>(
        `
          INSERT INTO users (id, email, password_hash, role, email_verified, phone)
          VALUES ($1, $2, $3, $4, true, NULL)
          RETURNING id, email, role, email_verified, phone, user_account_status
        `,
        [userId, input.email, hashPassword(randomPassword), "viewer"]
      );
      user = created.rows[0];
      await client.query(
        `
          INSERT INTO user_profiles (user_id, full_name, avatar_url)
          VALUES ($1, $2, $3)
          ON CONFLICT (user_id) DO UPDATE
          SET full_name = COALESCE(EXCLUDED.full_name, user_profiles.full_name),
              avatar_url = COALESCE(EXCLUDED.avatar_url, user_profiles.avatar_url),
              updated_at = NOW()
        `,
        [userId, input.fullName ?? null, input.avatarUrl ?? null]
      );
    } else {
      if (user.email_verified) {
        await client.query(`UPDATE users SET email_verified = true WHERE id = $1`, [user.id]);
      } else {
        // Pre-account-takeover qoruması: kimsə qurbanın e-poçtu ilə parol hesabı açıb onu
        // təsdiqləməyibsə, Google (e-poçtu təsdiqlənmiş) həmin hesaba bağlananda köhnə parol
        // ləğv olunur. Əks halda hücumçu öz parolu ilə bağlanmış hesaba girməyə davam edərdi.
        // Həqiqi sahib parol lazım olsa "parolu unutdum" ilə yenisini təyin edə bilər.
        await client.query(
          `UPDATE users SET email_verified = true, password_hash = $2 WHERE id = $1`,
          [user.id, hashPassword(randomUUID())]
        );
      }
      await client.query(
        `
          INSERT INTO user_profiles (user_id, full_name, avatar_url)
          VALUES ($1, $2, $3)
          ON CONFLICT (user_id) DO UPDATE
          SET full_name = COALESCE(EXCLUDED.full_name, user_profiles.full_name),
              avatar_url = COALESCE(EXCLUDED.avatar_url, user_profiles.avatar_url),
              updated_at = NOW()
        `,
        [user.id, input.fullName ?? null, input.avatarUrl ?? null]
      );
      const refreshed = await client.query<{
        id: string;
        email: string;
        role: string;
        email_verified: boolean;
        phone: string | null;
        user_account_status: string;
      }>(`SELECT id, email, role, email_verified, phone, user_account_status FROM users WHERE id = $1 LIMIT 1`, [user.id]);
      user = refreshed.rows[0] ?? user;
    }

    await client.query(
      `
        INSERT INTO user_oauth_accounts (id, user_id, provider, provider_user_id, email_at_provider)
        VALUES ($1, $2, 'google', $3, $4)
        ON CONFLICT (provider, provider_user_id) DO UPDATE
        SET user_id = EXCLUDED.user_id,
            email_at_provider = EXCLUDED.email_at_provider,
            last_login_at = NOW()
      `,
      [createUuidLikeId(), user.id, input.providerUserId, input.email]
    );

    await client.query("COMMIT");
    return mapUser({ ...user, email_verified: true });
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function getUserProfile(userId: string): Promise<(UserRecord & UserProfileRecord) | null> {
  await ensureSeedData();
  try {
    const pool = getPgPool();
    const result = await pool.query<{
      id: string;
      email: string;
      role: string;
      email_verified: boolean;
      phone: string | null;
      full_name: string | null;
      city: string | null;
      avatar_url: string | null;
      bio: string | null;
      store_name: string | null;
      store_logo_url: string | null;
      store_cover_url: string | null;
      store_description: string | null;
      store_whatsapp_phone: string | null;
      store_website_url: string | null;
      store_address: string | null;
      store_map_url: string | null;
      store_branches: unknown;
      store_working_hours: string | null;
      show_store_whatsapp: boolean | null;
      show_store_website: boolean | null;
    }>(
      `
        SELECT
          u.id, u.email, u.role, u.email_verified, u.phone,
          p.full_name, p.city, p.avatar_url, p.bio,
          p.store_name, p.store_logo_url, p.store_cover_url, p.store_description,
          p.store_whatsapp_phone, p.store_website_url, p.store_address, p.store_map_url, p.store_branches, p.store_working_hours,
          p.show_store_whatsapp, p.show_store_website
        FROM users u
        LEFT JOIN user_profiles p ON p.user_id = u.id
        WHERE u.id = $1
        LIMIT 1
      `,
      [userId]
    );
    const row = result.rows[0];
    if (!row) return null;
    return {
      ...mapUser(row),
      userId: row.id,
      fullName: row.full_name ?? undefined,
      city: row.city ?? undefined,
      avatarUrl: row.avatar_url ?? undefined,
      bio: row.bio ?? undefined,
      storeName: row.store_name ?? undefined,
      storeLogoUrl: row.store_logo_url ?? undefined,
      storeCoverUrl: row.store_cover_url ?? undefined,
      storeDescription: stripLegacyBranchNote(row.store_description) || undefined,
      storeWhatsappPhone: row.store_whatsapp_phone ?? undefined,
      storeWebsiteUrl: row.store_website_url ?? undefined,
      storeAddress: row.store_address ?? undefined,
      storeMapUrl: row.store_map_url ?? undefined,
      storeBranches: parseBranchesFromDb(row.store_branches, row.store_description, row.city ?? undefined),
      storeWorkingHours: row.store_working_hours ?? undefined,
      showStoreWhatsapp: row.show_store_whatsapp ?? undefined,
      showStoreWebsite: row.show_store_website ?? undefined
    };
  } catch {
    return null;
  }
}

export async function listUserFavorites(userId: string): Promise<string[]> {
  await ensureSeedData();
  try {
    const pool = getPgPool();
    const result = await pool.query<{ listing_id: string }>(
      `
        SELECT listing_id
        FROM favorites
        WHERE user_id = $1
        ORDER BY created_at DESC
      `,
      [userId]
    );
    return result.rows.map((row) => row.listing_id);
  } catch {
    return [];
  }
}

export async function toggleFavorite(userId: string, listingId: string): Promise<{ favorited: boolean }> {
  await ensureSeedData();
  const pool = getPgPool();
  const existing = await pool.query("SELECT 1 FROM favorites WHERE user_id = $1 AND listing_id = $2", [userId, listingId]);
  if ((existing.rowCount ?? 0) > 0) {
    await pool.query("DELETE FROM favorites WHERE user_id = $1 AND listing_id = $2", [userId, listingId]);
    return { favorited: false };
  }

  await pool.query(
    `
      INSERT INTO favorites (user_id, listing_id)
      VALUES ($1, $2)
      ON CONFLICT DO NOTHING
    `,
    [userId, listingId]
  );
  return { favorited: true };
}

export async function listSavedSearches(userId: string): Promise<Array<{ id: string; name: string; queryParams: Record<string, unknown> }>> {
  await ensureSeedData();
  try {
    const pool = getPgPool();
    const result = await pool.query<{ id: string; name: string; query_params: Record<string, unknown> }>(
      `
        SELECT id, name, query_params
        FROM saved_searches
        WHERE user_id = $1
        ORDER BY created_at DESC
      `,
      [userId]
    );
    return result.rows.map((row) => ({ id: row.id, name: row.name, queryParams: row.query_params }));
  } catch {
    return [];
  }
}

export async function saveSearch(userId: string, input: { name: string; queryParams: Record<string, unknown> }): Promise<void> {
  await ensureSeedData();
  const pool = getPgPool();
  await pool.query(
    `
      INSERT INTO saved_searches (id, user_id, name, query_params)
      VALUES ($1, $2, $3, $4::jsonb)
    `,
    [createUuidLikeId(), userId, input.name, JSON.stringify(input.queryParams)]
  );
}

// ── Public seller profile ──────────────────────────────────────────────────

export interface PublicSellerProfile {
  userId: string;
  displayName: string;
  city: string | null;
  memberSince: string | null;
  activeListingCount: number;
  sellerVerified: boolean;
  avatarUrl: string | null;
  bio: string | null;
  phone: string | null;
  emailVerified: boolean;
  kycApproved: boolean;
  // Store (mağaza) fields — populated when user has parts_store subscription
  isStore: boolean;
  isDealer: boolean;
  /** Present when owner also has a dealer_profiles row (salon public URL). */
  dealerProfileId: string | null;
  storeName: string | null;
  storeLogoUrl: string | null;
  storeCoverUrl: string | null;
  storeDescription: string | null;
  storeAddress: string | null;
  storeMapUrl: string | null;
  storeBranches: import("@/lib/business-branches").BusinessProfileBranch[];
  storeWhatsappPhone: string | null;
  storeWebsiteUrl: string | null;
  storeWorkingHours: string | null;
  showStoreWhatsapp: boolean;
  showStoreWebsite: boolean;
}

export async function getPublicSellerProfile(
  userId: string
): Promise<PublicSellerProfile | null> {
  try {
    await ensureSeedData();
    const pool = getPgPool();

    const userResult = await pool.query<{
      full_name: string | null;
      city: string | null;
      created_at: Date | null;
      email_verified: boolean;
      phone: string | null;
      avatar_url: string | null;
      bio: string | null;
      store_name: string | null;
      store_logo_url: string | null;
      store_cover_url: string | null;
      store_description: string | null;
      store_address: string | null;
      store_map_url: string | null;
      store_branches: unknown;
      store_whatsapp_phone: string | null;
      store_website_url: string | null;
      store_working_hours: string | null;
      show_store_whatsapp: boolean | null;
      show_store_website: boolean | null;
    }>(
      `SELECT up.full_name, up.city, u.created_at, u.email_verified, u.phone,
              up.avatar_url, up.bio,
              up.store_name, up.store_logo_url, up.store_cover_url, up.store_description,
              up.store_address, up.store_map_url, up.store_branches,
              up.store_whatsapp_phone, up.store_website_url, up.store_working_hours,
              up.show_store_whatsapp, up.show_store_website
       FROM users u
       LEFT JOIN user_profiles up ON up.user_id = u.id
       WHERE u.id = $1 LIMIT 1`,
      [userId]
    );
    const user = userResult.rows[0];
    if (!user) return null;

    const [storeResult, dealerResult, dealerProfileResult, kycResult] = await Promise.all([
      pool.query<{ count: string }>(
        `SELECT COUNT(*)::text as count FROM business_plan_subscriptions
         WHERE owner_user_id = $1 AND business_type = 'parts_store' AND status = 'active'
           AND (expires_at IS NULL OR expires_at > NOW())`,
        [userId]
      ),
      pool.query<{ count: string }>(
        `SELECT COUNT(*)::text as count FROM business_plan_subscriptions
         WHERE owner_user_id = $1 AND business_type = 'dealer' AND status = 'active'
           AND (expires_at IS NULL OR expires_at > NOW())`,
        [userId]
      ),
      pool.query<{ id: string }>(
        `SELECT id FROM dealer_profiles WHERE owner_user_id = $1 LIMIT 1`,
        [userId]
      ).catch(() => ({ rows: [] as Array<{ id: string }> })),
      pool.query<{ count: string }>(
        `SELECT COUNT(*)::text as count FROM user_kyc_profiles
         WHERE user_id = $1 AND status = 'approved'`,
        [userId]
      ).catch(() => ({ rows: [{ count: "0" }] })),
    ]);

    const isStore            = Number(storeResult.rows[0]?.count ?? 0) > 0;
    const isDealer           = Number(dealerResult.rows[0]?.count ?? 0) > 0;
    const dealerProfileId    = dealerProfileResult.rows[0]?.id ?? null;
    const kycApproved        = Number(kycResult.rows[0]?.count ?? 0) > 0;

    const listingCountResult = await pool.query<{ count: string }>(
      isStore
        ? `SELECT COUNT(*)::text as count FROM listings
           WHERE owner_user_id = $1 AND status = 'active'
             AND COALESCE(listing_kind, 'vehicle') = 'part'`
        : isDealer
          ? `SELECT COUNT(*)::text as count FROM listings
             WHERE owner_user_id = $1 AND status = 'active'
               AND COALESCE(listing_kind, 'vehicle') = 'vehicle'`
          : `SELECT COUNT(*)::text as count FROM listings
             WHERE owner_user_id = $1 AND status = 'active'`,
      [userId]
    );
    const activeListingCount = Number(listingCountResult.rows[0]?.count ?? 0);

    return {
      userId,
      displayName: user.store_name ?? user.full_name ?? "EkoMobil İstifadəçisi",
      city: user.city,
      memberSince: user.created_at?.toISOString() ?? null,
      activeListingCount,
      sellerVerified: user.email_verified,
      emailVerified: user.email_verified,
      phone: user.phone,
      kycApproved,
      avatarUrl: user.avatar_url,
      bio: user.bio,
      isStore,
      isDealer,
      dealerProfileId,
      storeName: user.store_name,
      storeLogoUrl: user.store_logo_url,
      storeCoverUrl: user.store_cover_url,
      storeDescription: stripLegacyBranchNote(user.store_description) || null,
      storeAddress: user.store_address,
      storeMapUrl: user.store_map_url,
      storeBranches: parseBranchesFromDb(user.store_branches, user.store_description, user.city ?? undefined),
      storeWhatsappPhone: user.store_whatsapp_phone,
      storeWebsiteUrl: user.store_website_url,
      storeWorkingHours: user.store_working_hours,
      showStoreWhatsapp: user.show_store_whatsapp ?? false,
      showStoreWebsite: user.show_store_website ?? false
    };
  } catch (error) {
    console.error("getPublicSellerProfile failed:", error);
    return null;
  }
}
