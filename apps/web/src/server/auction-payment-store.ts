import { randomUUID } from "node:crypto";
import {
  calcSellerCommission,
  getLotListingFeeAzn,
  getEffectiveNoShowPenaltyAzn,
  getEffectiveSellerBreachPenaltyAzn
} from "@/lib/auction-fees";
import type { PenaltyAmountsJson } from "@/lib/auction-system-settings";
import { getSystemSettings } from "@/server/system-settings-store";
import {
  type AuctionDepositRecord,
  type AuctionDepositStatus,
  type AuctionFinancialEventRecord,
  type AuctionParticipantRecord
} from "@/lib/auction";
import type { ListingKind } from "@/lib/marketplace-types";
import { getPgPool } from "@/lib/postgres";
import { prepareKapitalBankCheckoutSession } from "@/server/payments/kapital-bank-provider";
import { issueAndSendInvoice } from "@/server/invoice-store";
import { AUCTION_SERVICE_EVENT_LABELS } from "@/lib/invoice-labels";
import { getUserProfile } from "@/server/user-store";
import {
  getAuctionDepositsMemory,
  getAuctionFinancialEventsMemory,
  getAuctionListingsMemory,
  getAuctionParticipantsMemory
} from "@/server/auction-memory";
import { assertAuctionMemoryFallbackAllowed } from "@/server/auction-runtime";
import { getAuctionListing, recordAuctionAuditLog, resolveAuctionActivationStatus } from "@/server/auction-store";
import { getListingDetail } from "@/server/listing-store";

interface AuctionFinancialEventRow {
  id: string;
  auction_id: string;
  user_id: string | null;
  event_type: string;
  amount_azn: number;
  provider: string | null;
  status: string;
  checkout_url: string | null;
  payment_reference: string | null;
  provider_mode: string | null;
  checkout_strategy: string | null;
  provider_payload: AuctionFinancialEventRecord["providerPayload"] | null;
  notes: string | null;
  created_at: Date;
  updated_at: Date;
}

interface AuctionDepositRow {
  id: string;
  auction_id: string;
  bidder_user_id: string;
  amount_azn: number;
  provider: string;
  status: string;
  checkout_url: string | null;
  payment_reference: string | null;
  provider_mode: string | null;
  checkout_strategy: string | null;
  provider_payload: AuctionDepositRecord["providerPayload"] | null;
  returned_at: Date | null;
  forfeited_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

function mapFinancialEventRow(row: AuctionFinancialEventRow): AuctionFinancialEventRecord {
  return {
    id: row.id,
    auctionId: row.auction_id,
    userId: row.user_id ?? undefined,
    eventType: row.event_type as AuctionFinancialEventRecord["eventType"],
    amountAzn: row.amount_azn,
    provider: (row.provider as "kapital_bank" | null) ?? undefined,
    status: row.status as AuctionFinancialEventRecord["status"],
    checkoutUrl: row.checkout_url ?? undefined,
    paymentReference: row.payment_reference ?? undefined,
    providerMode: row.provider_mode as AuctionFinancialEventRecord["providerMode"],
    checkoutStrategy: row.checkout_strategy as AuctionFinancialEventRecord["checkoutStrategy"],
    providerPayload: row.provider_payload ?? undefined,
    notes: row.notes ?? undefined,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString()
  };
}

function mapDepositRow(row: AuctionDepositRow): AuctionDepositRecord {
  return {
    id: row.id,
    auctionId: row.auction_id,
    bidderUserId: row.bidder_user_id,
    amountAzn: row.amount_azn,
    provider: row.provider as "kapital_bank",
    status: row.status as AuctionDepositRecord["status"],
    checkoutUrl: row.checkout_url ?? undefined,
    paymentReference: row.payment_reference ?? undefined,
    providerMode: row.provider_mode as AuctionDepositRecord["providerMode"],
    checkoutStrategy: row.checkout_strategy as AuctionDepositRecord["checkoutStrategy"],
    providerPayload: row.provider_payload ?? undefined,
    returnedAt: row.returned_at?.toISOString(),
    forfeitedAt: row.forfeited_at?.toISOString(),
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString()
  };
}

function getServicePaymentAmount(
  eventType: AuctionFinancialEventRecord["eventType"],
  feeProfile: ListingKind,
  hammerPriceAzn?: number,
  penaltyAmounts?: PenaltyAmountsJson,
  sellerBreachAmounts?: PenaltyAmountsJson
): number {
  switch (eventType) {
    case "lot_fee":
      return getLotListingFeeAzn(feeProfile);
    case "no_show_penalty":
      return getEffectiveNoShowPenaltyAzn(feeProfile, penaltyAmounts);
    case "seller_breach_penalty":
      return getEffectiveSellerBreachPenaltyAzn(feeProfile, sellerBreachAmounts);
    case "seller_success_fee":
      return calcSellerCommission(hammerPriceAzn ?? 0, feeProfile);
    case "seller_performance_bond":
      return 0;
    case "bidder_deposit":
      return 0;
  }
}

export async function createAuctionServicePayment(input: {
  auctionId: string;
  actorUserId: string;
  eventType: Exclude<AuctionFinancialEventRecord["eventType"], "bidder_deposit">;
  notes?: string;
}): Promise<{ ok: true; payment: AuctionFinancialEventRecord } | { ok: false; error: string }> {
  const auction = await getAuctionListing(input.auctionId);
  if (!auction) return { ok: false, error: "Auksion tapılmadı" };
  let feeProfile: ListingKind = "vehicle";
  try {
    const listing = await getListingDetail(auction.listingId);
    feeProfile = listing?.listingKind === "part" ? "part" : "vehicle";
  } catch {
    // Fee profile defaults to vehicle in degraded mode.
  }

  const winnerUserId = auction.winnerUserId ?? auction.currentBidderUserId;
  let chargedUserId: string | undefined;
  if (input.eventType === "lot_fee") {
    if (auction.sellerUserId !== input.actorUserId) return { ok: false, error: "Lot haqqını yalnız satıcı yarada bilər" };
    chargedUserId = auction.sellerUserId;
  } else if (input.eventType === "seller_performance_bond") {
    if (auction.sellerUserId !== input.actorUserId) {
      return { ok: false, error: "Satıcı girov ödənişi yalnız satıcı yarada bilər" };
    }
    if (!auction.sellerBondRequired || !auction.sellerBondAmountAzn) {
      return { ok: false, error: "Bu lot üçün satıcı bond tələb olunmur" };
    }
    chargedUserId = auction.sellerUserId;
  } else if (input.eventType === "seller_success_fee") {
    if (auction.sellerUserId !== input.actorUserId) return { ok: false, error: "Success fee invoice yalnız satıcı üçün yaradıla bilər" };
    if (auction.status !== "completed" && !auction.saleConfirmedAt) {
      return { ok: false, error: "Success fee yalnız təsdiqlənmiş satışdan sonra yaradıla bilər" };
    }
    chargedUserId = auction.sellerUserId;
  } else if (input.eventType === "no_show_penalty") {
    if (auction.sellerUserId !== input.actorUserId) return { ok: false, error: "Alıcı öhdəlik haqqı checkout-u yalnız satıcı tərəfindən başladıla bilər" };
    if (auction.status !== "no_show") {
      return { ok: false, error: "No-show statusu qeydə alınmayıb" };
    }
    if (!winnerUserId) return { ok: false, error: "Qalib alıcı tapılmadı" };
    chargedUserId = winnerUserId;
  } else if (input.eventType === "seller_breach_penalty") {
    if (winnerUserId !== input.actorUserId) return { ok: false, error: "Satıcı öhdəlik haqqı checkout-u yalnız qalib alıcı tərəfindən yaradıla bilər" };
    if (auction.status !== "seller_breach") {
      return { ok: false, error: "Satıcı öhdəliyi pozulması qeydə alınmayıb" };
    }
    chargedUserId = auction.sellerUserId;
  } else {
    return { ok: false, error: "Naməlum ödəniş növü" };
  }

  let penaltyAmounts: PenaltyAmountsJson | undefined;
  let sellerBreachAmounts: PenaltyAmountsJson | undefined;
  if (input.eventType === "no_show_penalty" || input.eventType === "seller_breach_penalty") {
    try {
      const settings = await getSystemSettings();
      penaltyAmounts = settings.penaltyAmounts;
      sellerBreachAmounts = settings.sellerBreachAmounts;
    } catch {
      // Admin tənzimləməsi əlçatmazdırsa default AUCTION_FEES istifadə olunur.
    }
  }

  const amountAzn = getServicePaymentAmount(
    input.eventType,
    feeProfile,
    auction.currentBidAzn ?? auction.startingBidAzn,
    penaltyAmounts,
    sellerBreachAmounts
  );
  const resolvedAmountAzn =
    input.eventType === "seller_performance_bond" ? (auction.sellerBondAmountAzn ?? 0) : amountAzn;

  // Idempotency guard: do not create duplicate active/succeeded checkout for same obligation.
  try {
    const pool = getPgPool();
    const existingResult = await pool.query<AuctionFinancialEventRow>(
      `SELECT *
       FROM auction_financial_events
       WHERE auction_id = $1
         AND event_type = $2
         AND COALESCE(user_id, '') = COALESCE($3, '')
         AND status IN ('redirect_ready', 'pending', 'succeeded')
       ORDER BY created_at DESC
       LIMIT 1`,
      [input.auctionId, input.eventType, chargedUserId ?? null]
    );
    const existing = existingResult.rows[0];
    if (existing) {
      return { ok: true, payment: mapFinancialEventRow(existing) };
    }
  } catch (error) {
    assertAuctionMemoryFallbackAllowed(error);
    const existing = getAuctionFinancialEventsMemory()
      .filter(
        (entry) =>
          entry.auctionId === input.auctionId &&
          entry.eventType === input.eventType &&
          (entry.userId ?? null) === (chargedUserId ?? null) &&
          (entry.status === "redirect_ready" || entry.status === "pending" || entry.status === "succeeded")
      )
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))[0];
    if (existing) return { ok: true, payment: existing };
  }

  const id = randomUUID();
  let session;
  try {
    session = await prepareKapitalBankCheckoutSession({
      internalPaymentId: id,
      amountAzn: resolvedAmountAzn,
      description: `Auction ${input.eventType} payment`,
      checkoutPagePath: `/payments/auction-service/${id}`,
      callbackPath: "/api/payments/auction-service/callback",
      successPath: `/payments/auction-service/${id}?status=success`,
      cancelPath: `/payments/auction-service/${id}?status=cancelled`
    });
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Auksion ödəniş sessiyası yaradıla bilmədi"
    };
  }

  try {
    const pool = getPgPool();
    const result = await pool.query<AuctionFinancialEventRow>(
      `INSERT INTO auction_financial_events (
         id, auction_id, user_id, event_type, amount_azn, provider, status, checkout_url,
         provider_mode, checkout_strategy, provider_payload, notes
       )
       VALUES ($1, $2, $3, $4, $5, 'kapital_bank', 'redirect_ready', $6, $7, $8, $9::jsonb, $10)
       RETURNING *`,
      [
        id,
        input.auctionId,
        chargedUserId ?? null,
        input.eventType,
        resolvedAmountAzn,
        session.checkoutUrl,
        session.providerMode,
        session.checkoutStrategy,
        JSON.stringify(session.payload),
        input.notes ?? null
      ]
    );
    await recordAuctionAuditLog({
      auctionId: input.auctionId,
      actorUserId: input.actorUserId,
      actionType: `payment_${input.eventType}_created`,
      detail: `${input.eventType} created for ${resolvedAmountAzn} AZN`
    });
    return { ok: true, payment: mapFinancialEventRow(result.rows[0]) };
  } catch (error) {
    assertAuctionMemoryFallbackAllowed(error);
    const nowIso = new Date().toISOString();
    const payment: AuctionFinancialEventRecord = {
      id,
      auctionId: input.auctionId,
      userId: chargedUserId,
      eventType: input.eventType,
      amountAzn: resolvedAmountAzn,
      provider: "kapital_bank",
      status: "redirect_ready",
      checkoutUrl: session.checkoutUrl,
      providerMode: session.providerMode,
      checkoutStrategy: session.checkoutStrategy,
      providerPayload: session.payload,
      notes: input.notes,
      createdAt: nowIso,
      updatedAt: nowIso
    };
    getAuctionFinancialEventsMemory().unshift(payment);
    await recordAuctionAuditLog({
      auctionId: input.auctionId,
      actorUserId: input.actorUserId,
      actionType: `payment_${input.eventType}_created`,
      detail: `${input.eventType} created for ${resolvedAmountAzn} AZN`
    });
    return { ok: true, payment };
  }
}

export async function getAuctionServicePayment(paymentId: string): Promise<AuctionFinancialEventRecord | null> {
  try {
    const pool = getPgPool();
    const result = await pool.query<AuctionFinancialEventRow>(
      `SELECT * FROM auction_financial_events WHERE id = $1 LIMIT 1`,
      [paymentId]
    );
    return result.rows[0] ? mapFinancialEventRow(result.rows[0]) : null;
  } catch (error) {
    assertAuctionMemoryFallbackAllowed(error);
    return getAuctionFinancialEventsMemory().find((item) => item.id === paymentId) ?? null;
  }
}

export async function getAuctionServicePaymentByRemoteOrderId(remoteOrderId: string): Promise<AuctionFinancialEventRecord | null> {
  try {
    const pool = getPgPool();
    const result = await pool.query<AuctionFinancialEventRow>(
      `SELECT *
       FROM auction_financial_events
       WHERE payment_reference = $1
          OR provider_payload->>'remoteOrderId' = $1
       ORDER BY created_at DESC
       LIMIT 1`,
      [remoteOrderId]
    );
    return result.rows[0] ? mapFinancialEventRow(result.rows[0]) : null;
  } catch (error) {
    assertAuctionMemoryFallbackAllowed(error);
    return (
      getAuctionFinancialEventsMemory().find(
        (item) => item.paymentReference === remoteOrderId || item.providerPayload?.remoteOrderId === remoteOrderId
      ) ?? null
    );
  }
}

export async function finalizeAuctionServicePayment(input: {
  paymentId: string;
  status: "succeeded" | "failed" | "cancelled";
  paymentReference?: string;
}): Promise<{ ok: boolean; error?: string; payment?: AuctionFinancialEventRecord }> {
  const payment = await getAuctionServicePayment(input.paymentId);
  if (!payment) return { ok: false, error: "Ödəniş tapılmadı" };
  if (payment.status === "succeeded") {
    return { ok: true, payment };
  }

  const updateInMemory = () => {
    const item = getAuctionFinancialEventsMemory().find((entry) => entry.id === input.paymentId);
    if (!item) return null;
    item.status = input.status;
    item.paymentReference = input.paymentReference ?? item.paymentReference;
    item.updatedAt = new Date().toISOString();
    return item;
  };

  let updated: AuctionFinancialEventRecord | null = null;
  try {
    const pool = getPgPool();
    const result = await pool.query<AuctionFinancialEventRow>(
      `UPDATE auction_financial_events
       SET status = $2,
           payment_reference = COALESCE($3, payment_reference),
           updated_at = NOW()
       WHERE id = $1
         AND status <> 'succeeded'
       RETURNING *`,
      [input.paymentId, input.status, input.paymentReference ?? null]
    );
    if (result.rows[0]) {
      updated = mapFinancialEventRow(result.rows[0]);
    } else {
      const existing = await pool.query<AuctionFinancialEventRow>(
        `SELECT * FROM auction_financial_events WHERE id = $1 LIMIT 1`,
        [input.paymentId]
      );
      updated = existing.rows[0] ? mapFinancialEventRow(existing.rows[0]) : null;
    }
  } catch (error) {
    assertAuctionMemoryFallbackAllowed(error);
    updated = updateInMemory();
  }
  if (!updated) return { ok: false, error: "Ödəniş tapılmadı" };

  if (input.status === "succeeded" && updated.eventType === "lot_fee") {
    const auction = await getAuctionListing(updated.auctionId);
    if (auction) {
      // For high-value lots with seller performance bond requirement,
      // activation happens only after BOTH lot fee and seller bond succeed.
      let canActivate = true;
      if (auction.sellerBondRequired) {
        try {
          const bondResult = await getPgPool().query<{ c: string }>(
            `SELECT COUNT(*)::text AS c
             FROM auction_financial_events
             WHERE auction_id = $1
               AND event_type = 'seller_performance_bond'
               AND status = 'succeeded'`,
            [auction.id]
          );
          canActivate = Number(bondResult.rows[0]?.c ?? 0) > 0;
        } catch (error) {
          assertAuctionMemoryFallbackAllowed(error);
          canActivate = getAuctionFinancialEventsMemory().some(
            (entry) =>
              entry.auctionId === auction.id &&
              entry.eventType === "seller_performance_bond" &&
              entry.status === "succeeded"
          );
        }
      }
      const nextStatus = canActivate
        ? resolveAuctionActivationStatus(new Date(auction.startsAt), new Date(auction.endsAt))
        : "draft";
      try {
        await getPgPool().query(
          `UPDATE auction_listings SET status = $2, updated_at = NOW() WHERE id = $1`,
          [auction.id, nextStatus]
        );
      } catch (error) {
        assertAuctionMemoryFallbackAllowed(error);
        const item = getAuctionListingsMemory().find((entry) => entry.id === auction.id);
        if (item) {
          item.status = nextStatus;
          item.updatedAt = new Date().toISOString();
        }
      }
    }
  }

  if (input.status === "succeeded" && updated.eventType === "seller_performance_bond") {
    const auction = await getAuctionListing(updated.auctionId);
    if (auction) {
      let lotFeeSucceeded = false;
      try {
        const lotResult = await getPgPool().query<{ c: string }>(
          `SELECT COUNT(*)::text AS c
           FROM auction_financial_events
           WHERE auction_id = $1
             AND event_type = 'lot_fee'
             AND status = 'succeeded'`,
          [auction.id]
        );
        lotFeeSucceeded = Number(lotResult.rows[0]?.c ?? 0) > 0;
      } catch (error) {
        assertAuctionMemoryFallbackAllowed(error);
        lotFeeSucceeded = getAuctionFinancialEventsMemory().some(
          (entry) => entry.auctionId === auction.id && entry.eventType === "lot_fee" && entry.status === "succeeded"
        );
      }
      if (lotFeeSucceeded) {
        const nextStatus = resolveAuctionActivationStatus(new Date(auction.startsAt), new Date(auction.endsAt));
        try {
          await getPgPool().query(
            `UPDATE auction_listings SET status = $2, updated_at = NOW() WHERE id = $1`,
            [auction.id, nextStatus]
          );
        } catch (error) {
          assertAuctionMemoryFallbackAllowed(error);
          const item = getAuctionListingsMemory().find((entry) => entry.id === auction.id);
          if (item) {
            item.status = nextStatus;
            item.updatedAt = new Date().toISOString();
          }
        }
      }
    }
  }

  await recordAuctionAuditLog({
    auctionId: updated.auctionId,
    actorUserId: updated.userId,
    actionType: `payment_${updated.eventType}_${input.status}`,
    detail: `${updated.eventType} marked ${input.status}`
  });

  // Öhdəlik haqqı ödənildikdə istifadəçinin penalty balansı azaldılır.
  // GREATEST(0,...) mənfi balansa yol vermir.
  if (
    input.status === "succeeded" &&
    (updated.eventType === "no_show_penalty" || updated.eventType === "seller_breach_penalty") &&
    updated.userId
  ) {
    try {
      await getPgPool().query(
        `UPDATE users
         SET penalty_balance_azn = GREATEST(0, penalty_balance_azn - $1)
         WHERE id = $2`,
        [updated.amountAzn, updated.userId]
      );
    } catch {
      // Memory fallback rejimindədir — ops paneldən manual tənzimləmə lazım ola bilər.
    }
  }

  // Uğurlu auksion xidmət ödənişləri üçün invoys (depozit istisna — ayrıca idarə olunur)
  if (input.status === "succeeded" && updated.userId) {
    try {
      const userProfile = await getUserProfile(updated.userId);
      if (userProfile?.email) {
        const eventLabel = AUCTION_SERVICE_EVENT_LABELS[updated.eventType] ?? updated.eventType;
        await issueAndSendInvoice({
          userId: updated.userId,
          userEmail: userProfile.email,
          userName: userProfile.fullName ?? userProfile.email,
          paymentType: "auction_service",
          paymentId: updated.id,
          amountAzn: updated.amountAzn,
          description: `${eventLabel} – Auksion #${updated.auctionId.slice(0, 8)}`,
          paymentReference: updated.paymentReference,
          appBaseUrl: process.env.NEXT_PUBLIC_APP_URL ?? "https://ekomobil.az"
        });
      }
    } catch {
      // invoys xətaları ödənişi bloklamır
    }
  }

  return { ok: true, payment: updated };
}

async function updateParticipantDepositStatus(
  auctionId: string,
  bidderUserId: string,
  status: AuctionParticipantRecord["depositStatus"]
): Promise<void> {
  try {
    await getPgPool().query(
      `UPDATE auction_participants
       SET deposit_status = $3, updated_at = NOW()
       WHERE auction_id = $1 AND bidder_user_id = $2`,
      [auctionId, bidderUserId, status]
    );
  } catch (error) {
    assertAuctionMemoryFallbackAllowed(error);
    const item = getAuctionParticipantsMemory().find((entry) => entry.auctionId === auctionId && entry.bidderUserId === bidderUserId);
    if (item) {
      item.depositStatus = status;
      item.updatedAt = new Date().toISOString();
    }
  }
}

export async function createAuctionDeposit(input: {
  auctionId: string;
  bidderUserId: string;
}): Promise<{ ok: true; deposit: AuctionDepositRecord } | { ok: false; error: string }> {
  const auction = await getAuctionListing(input.auctionId);
  if (!auction) return { ok: false, error: "Auksion tapılmadı" };
  if (!auction.depositRequired || !auction.depositAmountAzn) {
    return { ok: false, error: "Bu lot üçün deposit tələb olunmur" };
  }
  if (auction.sellerUserId === input.bidderUserId) {
    return { ok: false, error: "Satıcı deposit yarada bilməz" };
  }

  // Idempotency guard: reuse existing active/held deposit instead of creating duplicates.
  try {
    const pool = getPgPool();
    const existingResult = await pool.query<AuctionDepositRow>(
      `SELECT *
       FROM auction_deposits
       WHERE auction_id = $1
         AND bidder_user_id = $2
         AND status IN ('redirect_ready', 'pending', 'held')
       ORDER BY created_at DESC
       LIMIT 1`,
      [input.auctionId, input.bidderUserId]
    );
    const existing = existingResult.rows[0];
    if (existing) {
      const mapped = mapDepositRow(existing);
      await updateParticipantDepositStatus(input.auctionId, input.bidderUserId, mapped.status);
      return { ok: true, deposit: mapped };
    }
  } catch (error) {
    assertAuctionMemoryFallbackAllowed(error);
    const existing = getAuctionDepositsMemory()
      .filter(
        (entry) =>
          entry.auctionId === input.auctionId &&
          entry.bidderUserId === input.bidderUserId &&
          (entry.status === "redirect_ready" || entry.status === "pending" || entry.status === "held")
      )
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))[0];
    if (existing) {
      await updateParticipantDepositStatus(input.auctionId, input.bidderUserId, existing.status);
      return { ok: true, deposit: existing };
    }
  }

  const id = randomUUID();
  let session;
  try {
    session = await prepareKapitalBankCheckoutSession({
      internalPaymentId: id,
      amountAzn: auction.depositAmountAzn,
      description: "Auction bidder deposit",
      checkoutPagePath: `/payments/auction-deposit/${id}`,
      callbackPath: "/api/payments/auction-deposit/callback",
      successPath: `/payments/auction-deposit/${id}?status=success`,
      cancelPath: `/payments/auction-deposit/${id}?status=cancelled`
    });
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Deposit ödəniş sessiyası yaradıla bilmədi"
    };
  }
  try {
    const pool = getPgPool();
    const result = await pool.query<AuctionDepositRow>(
      `INSERT INTO auction_deposits (
         id, auction_id, bidder_user_id, amount_azn, provider, status, checkout_url,
         provider_mode, checkout_strategy, provider_payload
       )
       VALUES ($1, $2, $3, $4, 'kapital_bank', 'redirect_ready', $5, $6, $7, $8::jsonb)
       RETURNING *`,
      [
        id,
        input.auctionId,
        input.bidderUserId,
        auction.depositAmountAzn,
        session.checkoutUrl,
        session.providerMode,
        session.checkoutStrategy,
        JSON.stringify(session.payload)
      ]
    );
    await updateParticipantDepositStatus(input.auctionId, input.bidderUserId, "redirect_ready");
    await recordAuctionAuditLog({
      auctionId: input.auctionId,
      actorUserId: input.bidderUserId,
      actionType: "auction_deposit_created",
      detail: `Deposit created for ${auction.depositAmountAzn} AZN`
    });
    return { ok: true, deposit: mapDepositRow(result.rows[0]) };
  } catch (error) {
    assertAuctionMemoryFallbackAllowed(error);
    const nowIso = new Date().toISOString();
    const deposit: AuctionDepositRecord = {
      id,
      auctionId: input.auctionId,
      bidderUserId: input.bidderUserId,
      amountAzn: auction.depositAmountAzn,
      provider: "kapital_bank",
      status: "redirect_ready",
      checkoutUrl: session.checkoutUrl,
      providerMode: session.providerMode,
      checkoutStrategy: session.checkoutStrategy,
      providerPayload: session.payload,
      createdAt: nowIso,
      updatedAt: nowIso
    };
    getAuctionDepositsMemory().unshift(deposit);
    await updateParticipantDepositStatus(input.auctionId, input.bidderUserId, "redirect_ready");
    await recordAuctionAuditLog({
      auctionId: input.auctionId,
      actorUserId: input.bidderUserId,
      actionType: "auction_deposit_created",
      detail: `Deposit created for ${auction.depositAmountAzn} AZN`
    });
    return { ok: true, deposit };
  }
}

export async function getAuctionDeposit(depositId: string): Promise<AuctionDepositRecord | null> {
  try {
    const pool = getPgPool();
    const result = await pool.query<AuctionDepositRow>(
      `SELECT * FROM auction_deposits WHERE id = $1 LIMIT 1`,
      [depositId]
    );
    return result.rows[0] ? mapDepositRow(result.rows[0]) : null;
  } catch (error) {
    assertAuctionMemoryFallbackAllowed(error);
    return getAuctionDepositsMemory().find((item) => item.id === depositId) ?? null;
  }
}

export async function getAuctionDepositByRemoteOrderId(remoteOrderId: string): Promise<AuctionDepositRecord | null> {
  try {
    const pool = getPgPool();
    const result = await pool.query<AuctionDepositRow>(
      `SELECT *
       FROM auction_deposits
       WHERE payment_reference = $1
          OR provider_payload->>'remoteOrderId' = $1
       ORDER BY created_at DESC
       LIMIT 1`,
      [remoteOrderId]
    );
    return result.rows[0] ? mapDepositRow(result.rows[0]) : null;
  } catch (error) {
    assertAuctionMemoryFallbackAllowed(error);
    return (
      getAuctionDepositsMemory().find(
        (item) => item.paymentReference === remoteOrderId || item.providerPayload?.remoteOrderId === remoteOrderId
      ) ?? null
    );
  }
}

/** Bank callback-i ilə yekunlaşdırıla bilən depozit statusları. */
const FINALIZABLE_DEPOSIT_STATUSES: AuctionDepositStatus[] = ["pending", "redirect_ready", "failed"];

export async function finalizeAuctionDeposit(input: {
  depositId: string;
  status: "succeeded" | "failed" | "cancelled";
  paymentReference?: string;
}): Promise<{ ok: boolean; error?: string; deposit?: AuctionDepositRecord }> {
  const deposit = await getAuctionDeposit(input.depositId);
  if (!deposit) return { ok: false, error: "Deposit tapılmadı" };
  // Yalnız hələ yekunlaşmamış depozitlər callback ilə dəyişə bilər. Təkrar gələn bank
  // callback-i artıq qaytarılmış (returned) və ya tutulmuş (forfeited) depoziti yenidən
  // "held" etməməlidir.
  if (!FINALIZABLE_DEPOSIT_STATUSES.includes(deposit.status)) {
    return { ok: true, deposit };
  }

  const nextStatus =
    input.status === "succeeded"
      ? "held"
      : input.status === "cancelled"
        ? "cancelled"
        : "failed";

  let updated: AuctionDepositRecord | null = null;
  try {
    const pool = getPgPool();
    const result = await pool.query<AuctionDepositRow>(
      `UPDATE auction_deposits
       SET status = $2,
           payment_reference = COALESCE($3, payment_reference),
           updated_at = NOW()
       WHERE id = $1
         AND status = ANY($4::text[])
       RETURNING *`,
      [input.depositId, nextStatus, input.paymentReference ?? null, FINALIZABLE_DEPOSIT_STATUSES]
    );
    if (result.rows[0]) {
      updated = mapDepositRow(result.rows[0]);
    } else {
      // Paralel callback artıq statusu dəyişib — heç bir yan təsir (audit, faktura) etmə.
      const existing = await pool.query<AuctionDepositRow>(`SELECT * FROM auction_deposits WHERE id = $1 LIMIT 1`, [input.depositId]);
      return existing.rows[0]
        ? { ok: true, deposit: mapDepositRow(existing.rows[0]) }
        : { ok: false, error: "Deposit tapılmadı" };
    }
  } catch (error) {
    assertAuctionMemoryFallbackAllowed(error);
    const item = getAuctionDepositsMemory().find((entry) => entry.id === input.depositId);
    if (item && !FINALIZABLE_DEPOSIT_STATUSES.includes(item.status)) {
      return { ok: true, deposit: item };
    }
    if (item) {
      item.status = nextStatus;
      item.paymentReference = input.paymentReference ?? item.paymentReference;
      item.updatedAt = new Date().toISOString();
      updated = item;
    }
  }
  if (!updated) return { ok: false, error: "Deposit tapılmadı" };

  await updateParticipantDepositStatus(updated.auctionId, updated.bidderUserId, updated.status);
  await recordAuctionAuditLog({
    auctionId: updated.auctionId,
    actorUserId: updated.bidderUserId,
    actionType: `auction_deposit_${input.status}`,
    detail: `Deposit marked ${input.status}`
  });

  // Issue invoice and send email for successful deposits (non-blocking)
  if (input.status === "succeeded") {
    try {
      const userProfile = await getUserProfile(updated.bidderUserId);
      if (userProfile?.email) {
        await issueAndSendInvoice({
          userId: updated.bidderUserId,
          userEmail: userProfile.email,
          userName: userProfile.fullName ?? userProfile.email,
          paymentType: "auction_deposit",
          paymentId: updated.id,
          amountAzn: updated.amountAzn,
          description: `Auksion depoziti – #${updated.auctionId.slice(0, 8)}`,
          paymentReference: updated.paymentReference,
          appBaseUrl: process.env.NEXT_PUBLIC_APP_URL ?? "https://ekomobil.az"
        });
      }
    } catch {
      // invoice errors are non-critical
    }
  }

  return { ok: true, deposit: updated };
}
