import test from "node:test";
import assert from "node:assert/strict";
import type { ListingPlanPaymentRecord } from "@/lib/payments";
import { finalizeListingPlanPayment, getListingPlanPayment } from "./payment-store";

// Bazasız: getPgPool xəta atır → yalnız inkişaf rejimində in-memory fallback işləyir.
delete (process.env as Record<string, string | undefined>).DATABASE_URL;

const globalForPayments = globalThis as unknown as { ekomobilPayments?: ListingPlanPaymentRecord[] };

function seedPayment(overrides: Partial<ListingPlanPaymentRecord> = {}): ListingPlanPaymentRecord {
  const now = new Date().toISOString();
  const payment: ListingPlanPaymentRecord = {
    id: `pay-${Math.random().toString(36).slice(2)}`,
    listingId: "listing-1",
    ownerUserId: "owner-1",
    planType: "vip",
    amountAzn: 20,
    source: "publish",
    provider: "kapital_bank",
    status: "redirect_ready",
    checkoutUrl: "https://example.test/checkout",
    createdAt: now,
    updatedAt: now,
    ...overrides
  } as ListingPlanPaymentRecord;
  globalForPayments.ekomobilPayments = [payment, ...(globalForPayments.ekomobilPayments ?? [])];
  return payment;
}

async function withNodeEnv<T>(value: string, fn: () => Promise<T>): Promise<T> {
  const env = process.env as Record<string, string | undefined>;
  const previous = env.NODE_ENV;
  env.NODE_ENV = value;
  try {
    return await fn();
  } finally {
    env.NODE_ENV = previous;
  }
}

test("listing ödənişi: uğursuz/ləğv callback-i statusu dəyişir", async () => {
  await withNodeEnv("development", async () => {
    const failed = seedPayment();
    const result = await finalizeListingPlanPayment({ paymentId: failed.id, status: "failed" });
    assert.equal(result.ok, true);
    assert.equal(result.payment?.status, "failed");

    const cancelled = seedPayment();
    const cancelResult = await finalizeListingPlanPayment({ paymentId: cancelled.id, status: "cancelled" });
    assert.equal(cancelResult.payment?.status, "cancelled");
  });
});

test("listing ödənişi: artıq uğurlu ödəniş təkrar callback ilə dəyişmir (idempotent)", async () => {
  await withNodeEnv("development", async () => {
    const paid = seedPayment({ status: "succeeded", providerReference: "bank-1" });
    const again = await finalizeListingPlanPayment({ paymentId: paid.id, status: "cancelled" });
    assert.equal(again.ok, true);
    assert.equal(again.payment?.status, "succeeded");
    assert.equal(again.payment?.providerReference, "bank-1");
  });
});

test("listing ödənişi: plan tətbiq edilə bilməsə ödəniş 'succeeded' qalmır (callback təkrarlana bilsin)", async () => {
  await withNodeEnv("development", async () => {
    // Bazasız mühitdə elan tapılmır → applyListingPlanForOwner uğursuz olur.
    const payment = seedPayment({ listingId: "missing-listing" });
    const result = await finalizeListingPlanPayment({ paymentId: payment.id, status: "succeeded", providerReference: "bank-2" });
    assert.equal(result.ok, false);
    const current = await getListingPlanPayment(payment.id);
    assert.notEqual(current?.status, "succeeded");
  });
});

test("listing ödənişi: naməlum ödəniş üçün xəta qaytarılır", async () => {
  await withNodeEnv("development", async () => {
    const result = await finalizeListingPlanPayment({ paymentId: "does-not-exist", status: "succeeded" });
    assert.equal(result.ok, false);
  });
});

test("listing ödənişi: production-da baza xətası in-memory qeydə düşmür", async () => {
  const payment = seedPayment();
  await withNodeEnv("production", async () => {
    await assert.rejects(getListingPlanPayment(payment.id));
  });
});
