import { randomUUID } from "node:crypto";
import { calculateListingFee, getPlanById, isPaidPlan } from "@/lib/listing-plans";
import {
  type PaymentProviderPayload,
  type ListingPlanPaymentRecord,
  type ListingPlanPaymentSource,
  type ListingPlanPaymentStatus
} from "@/lib/payments";
import { getPgPool } from "@/lib/postgres";
import { applyListingPlanForOwner, validateListingOwnership } from "@/server/listing-store";
import { prepareKapitalBankCheckoutSession } from "@/server/payments/kapital-bank-provider";
import { issueAndSendInvoice } from "@/server/invoice-store";
import { getUserProfile } from "@/server/user-store";

const globalForPayments = globalThis as unknown as {
  ekomobilPayments?: ListingPlanPaymentRecord[];
};

/**
 * In-memory ödəniş qeydləri yalnız lokal inkişaf/test üçündür. Production-da (Vercel Fluid,
 * çoxlu instansiya) DB xətası zamanı yaddaşda saxlanan ödəniş başqa instansiyaya gələn bank
 * callback-ində tapılmır — pul alınır, plan isə tətbiq olunmur. Ona görə production-da DB
 * xətası açıq xəta kimi qaytarılır.
 */
function canUsePaymentMemoryFallback(): boolean {
  return process.env.NODE_ENV !== "production";
}

function getCreatedPayments(): ListingPlanPaymentRecord[] {
  if (!globalForPayments.ekomobilPayments) {
    globalForPayments.ekomobilPayments = [];
  }
  return globalForPayments.ekomobilPayments;
}

interface PaymentRow {
  id: string;
  listing_id: string;
  owner_user_id: string;
  plan_type: string;
  amount_azn: number;
  source: string;
  provider: string;
  status: string;
  checkout_url: string;
  provider_reference: string | null;
  provider_mode: string | null;
  checkout_strategy: string | null;
  provider_payload: PaymentProviderPayload | null;
  completed_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

interface ListingPriceRow {
  price_azn: number;
}

function mapRow(row: PaymentRow): ListingPlanPaymentRecord {
  return {
    id: row.id,
    listingId: row.listing_id,
    ownerUserId: row.owner_user_id,
    planType: row.plan_type as "standard" | "vip",
    amountAzn: row.amount_azn,
    source: row.source as ListingPlanPaymentSource,
    provider: row.provider as "kapital_bank",
    status: row.status as ListingPlanPaymentStatus,
    checkoutUrl: row.checkout_url,
    providerReference: row.provider_reference ?? undefined,
    providerMode: row.provider_mode as ListingPlanPaymentRecord["providerMode"],
    checkoutStrategy: row.checkout_strategy as ListingPlanPaymentRecord["checkoutStrategy"],
    providerPayload: row.provider_payload ?? undefined,
    completedAt: row.completed_at?.toISOString(),
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString()
  };
}

async function getListingPriceAzn(listingId: string): Promise<number | null> {
  try {
    const pool = getPgPool();
    const result = await pool.query<ListingPriceRow>(
      `SELECT price_azn FROM listings WHERE id = $1 LIMIT 1`,
      [listingId]
    );
    const value = result.rows[0]?.price_azn;
    return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}

export async function createListingPlanPayment(input: {
  listingId: string;
  ownerUserId: string;
  planType: "standard" | "vip";
  source: ListingPlanPaymentSource;
}): Promise<{ ok: true; payment: ListingPlanPaymentRecord } | { ok: false; error: string }> {
  const ownership = await validateListingOwnership(input.listingId, input.ownerUserId);
  if (!ownership.ok) {
    return { ok: false, error: ownership.error ?? "Elan tapılmadı" };
  }

  const plan = getPlanById(input.planType);
  if (!plan || !isPaidPlan(input.planType)) {
    return { ok: false, error: "Ödəniş üçün keçərli plan seçin" };
  }

  // Professional billing: listing plan payment amount follows dynamic pricing tiers.
  const listingPriceAzn = await getListingPriceAzn(input.listingId);
  const baseAmountAzn =
    listingPriceAzn && listingPriceAzn > 0
      ? calculateListingFee(input.planType, listingPriceAzn)
      : plan.priceAzn;

  const amountAzn = baseAmountAzn;

  // Idempotency: if a recent unfinished payment exists for the same listing/owner/plan,
  // reuse it instead of creating a duplicate bank session on double-submit / retry.
  try {
    const pool = getPgPool();
    const existing = await pool.query<PaymentRow>(
      `SELECT * FROM listing_plan_payments
       WHERE listing_id = $1 AND owner_user_id = $2 AND plan_type = $3
         AND status = 'redirect_ready'
         AND checkout_url IS NOT NULL
         AND created_at > NOW() - INTERVAL '30 minutes'
       ORDER BY created_at DESC
       LIMIT 1`,
      [input.listingId, input.ownerUserId, input.planType]
    );
    if (existing.rows[0]) {
      return { ok: true, payment: mapRow(existing.rows[0]) };
    }
  } catch {
    // Non-fatal: fall through and create a new payment.
  }

  const id = randomUUID();
  let session;
  try {
    session = await prepareKapitalBankCheckoutSession({
      internalPaymentId: id,
      amountAzn,
      description: `Listing ${input.planType} plan payment`,
      checkoutPagePath: `/payments/listing-plan/${id}`,
      callbackPath: "/api/payments/kapital-bank/callback",
      successPath: `/listings/${input.listingId}?payment=success`,
      cancelPath: `/payments/listing-plan/${id}?status=cancelled`
    });
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Ödəniş sessiyası yaradıla bilmədi"
    };
  }

  try {
    const pool = getPgPool();
    const result = await pool.query<PaymentRow>(
      `INSERT INTO listing_plan_payments (
         id, listing_id, owner_user_id, plan_type, amount_azn, source, provider, status, checkout_url,
         provider_mode, checkout_strategy, provider_payload
       )
       VALUES ($1, $2, $3, $4, $5, $6, 'kapital_bank', 'redirect_ready', $7, $8, $9, $10::jsonb)
       RETURNING *`,
      [
        id,
        input.listingId,
        input.ownerUserId,
        input.planType,
        amountAzn,
        input.source,
        session.checkoutUrl,
        session.providerMode,
        session.checkoutStrategy,
        JSON.stringify(session.payload)
      ]
    );
    return { ok: true, payment: mapRow(result.rows[0]) };
  } catch (error) {
    if (!canUsePaymentMemoryFallback()) {
      console.error("[payment-store] listing_plan_payments insert failed:", error);
      return { ok: false, error: "Ödəniş yaradıla bilmədi. Bir az sonra yenidən cəhd edin." };
    }
    const payment: ListingPlanPaymentRecord = {
      id,
      listingId: input.listingId,
      ownerUserId: input.ownerUserId,
      planType: input.planType,
      amountAzn,
      source: input.source,
      provider: "kapital_bank",
      status: "redirect_ready",
      checkoutUrl: session.checkoutUrl,
      providerMode: session.providerMode,
      checkoutStrategy: session.checkoutStrategy,
      providerPayload: session.payload,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    getCreatedPayments().unshift(payment);
    return { ok: true, payment };
  }
}

export async function getListingPlanPayment(paymentId: string): Promise<ListingPlanPaymentRecord | null> {
  try {
    const pool = getPgPool();
    const result = await pool.query<PaymentRow>(
      `SELECT * FROM listing_plan_payments WHERE id = $1 LIMIT 1`,
      [paymentId]
    );
    return result.rows[0] ? mapRow(result.rows[0]) : null;
  } catch (error) {
    if (!canUsePaymentMemoryFallback()) throw error;
    return getCreatedPayments().find((item) => item.id === paymentId) ?? null;
  }
}

/** Returns the most recent open (non-succeeded, non-cancelled) payment for a listing + user. */
export async function getLatestPendingPaymentForListing(
  listingId: string,
  ownerUserId: string
): Promise<ListingPlanPaymentRecord | null> {
  try {
    const pool = getPgPool();
    const result = await pool.query<PaymentRow>(
      `SELECT * FROM listing_plan_payments
       WHERE listing_id = $1 AND owner_user_id = $2
         AND status NOT IN ('succeeded', 'cancelled')
       ORDER BY created_at DESC
       LIMIT 1`,
      [listingId, ownerUserId]
    );
    return result.rows[0] ? mapRow(result.rows[0]) : null;
  } catch (error) {
    if (!canUsePaymentMemoryFallback()) {
      console.error("[payment-store] pending payment lookup failed:", error);
      return null;
    }
    return (
      getCreatedPayments().find(
        (item) =>
          item.listingId === listingId &&
          item.ownerUserId === ownerUserId &&
          item.status !== "succeeded" &&
          item.status !== "cancelled"
      ) ?? null
    );
  }
}

export async function getListingPlanPaymentByRemoteOrderId(remoteOrderId: string): Promise<ListingPlanPaymentRecord | null> {
  try {
    const pool = getPgPool();
    const result = await pool.query<PaymentRow>(
      `SELECT *
       FROM listing_plan_payments
       WHERE provider_reference = $1
          OR provider_payload->>'remoteOrderId' = $1
       ORDER BY created_at DESC
       LIMIT 1`,
      [remoteOrderId]
    );
    return result.rows[0] ? mapRow(result.rows[0]) : null;
  } catch (error) {
    if (!canUsePaymentMemoryFallback()) throw error;
    return (
      getCreatedPayments().find(
        (item) =>
          item.providerReference === remoteOrderId ||
          item.providerPayload?.remoteOrderId === remoteOrderId
      ) ?? null
    );
  }
}

async function setListingPlanPaymentStatus(
  paymentId: string,
  status: ListingPlanPaymentStatus,
  providerReference?: string
): Promise<ListingPlanPaymentRecord | null> {
  try {
    const pool = getPgPool();
    const result = await pool.query<PaymentRow>(
      `UPDATE listing_plan_payments
       SET status = $2,
           provider_reference = COALESCE($3, provider_reference),
           completed_at = CASE WHEN $2 = 'succeeded' THEN NOW() ELSE completed_at END,
           updated_at = NOW()
       WHERE id = $1
         AND status <> 'succeeded'
       RETURNING *`,
      [paymentId, status, providerReference ?? null]
    );
    return result.rows[0] ? mapRow(result.rows[0]) : null;
  } catch (error) {
    if (!canUsePaymentMemoryFallback()) {
      console.error("[payment-store] status update failed:", error);
      return null;
    }
    const payment = getCreatedPayments().find((item) => item.id === paymentId) ?? null;
    if (!payment) return null;
    payment.status = status;
    payment.providerReference = providerReference ?? payment.providerReference;
    payment.updatedAt = new Date().toISOString();
    if (status === "succeeded") {
      payment.completedAt = payment.updatedAt;
    }
    return payment;
  }
}

export async function finalizeListingPlanPayment(input: {
  paymentId: string;
  status: Extract<ListingPlanPaymentStatus, "succeeded" | "failed" | "cancelled">;
  providerReference?: string;
}): Promise<{ ok: boolean; error?: string; payment?: ListingPlanPaymentRecord }> {
  const payment = await getListingPlanPayment(input.paymentId);
  if (!payment) {
    return { ok: false, error: "Ödəniş tapılmadı" };
  }

  if (payment.status === "succeeded") {
    return { ok: true, payment };
  }

  if (input.status !== "succeeded") {
    const updatedPayment = await setListingPlanPaymentStatus(
      input.paymentId,
      input.status,
      input.providerReference
    );
    if (!updatedPayment) {
      return { ok: false, error: "Ödəniş tapılmadı" };
    }
    return { ok: true, payment: updatedPayment };
  }

  // Atomically claim the payment as succeeded first. The `AND status <> 'succeeded'`
  // predicate in the UPDATE makes this a lock: only one concurrent callback gets the
  // row back, and the entitlement is applied only after a succeeded record exists.
  const updatedPayment = await setListingPlanPaymentStatus(
    input.paymentId,
    input.status,
    input.providerReference
  );
  if (!updatedPayment) {
    // Either another callback already finalized it, or the row is gone. Re-check.
    const current = await getListingPlanPayment(input.paymentId);
    if (current?.status === "succeeded") {
      return { ok: true, payment: current };
    }
    return { ok: false, error: "Ödəniş statusu yenilənə bilmədi" };
  }

  const applyResult = await applyListingPlanForOwner(payment.listingId, payment.ownerUserId, payment.planType, {
    activate: payment.source === "publish"
  });
  if (!applyResult.ok) {
    // Plan application failed after payment was marked succeeded.
    // Roll back payment status so the bank callback can be retried.
    try {
      await setListingPlanPaymentStatus(input.paymentId, "pending", input.providerReference);
    } catch (rollbackErr) {
      console.error("[payment-store] Rollback after failed plan apply:", rollbackErr);
    }
    return { ok: false, error: applyResult.error ?? "Plan tətbiq edilə bilmədi" };
  }

  // Issue invoice and send email (non-blocking – errors do not fail the payment)
  try {
    const userProfile = await getUserProfile(updatedPayment.ownerUserId);
    if (userProfile?.email) {
      const planLabel = updatedPayment.planType === "vip" ? "VIP Plan" : "Standart Plan";
      await issueAndSendInvoice({
        userId: updatedPayment.ownerUserId,
        userEmail: userProfile.email,
        userName: userProfile.fullName ?? userProfile.email,
        paymentType: "listing_plan",
        paymentId: updatedPayment.id,
        amountAzn: updatedPayment.amountAzn,
        description: `${planLabel} – Elan #${updatedPayment.listingId.slice(0, 8)}`,
        paymentReference: updatedPayment.providerReference,
        appBaseUrl: process.env.NEXT_PUBLIC_APP_URL ?? "https://ekomobil.az"
      });
    }
  } catch {
    // invoice errors are non-critical
  }

  return { ok: true, payment: updatedPayment };
}
