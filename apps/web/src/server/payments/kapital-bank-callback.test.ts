import test from "node:test";
import assert from "node:assert/strict";
import {
  mapKapitalBankOrderStatus,
  resolveKapitalBankPaymentStatus,
  toKapitalBankInternalStatus,
  verifyKapitalBankWebhookSignature
} from "./kapital-bank-callback";

test("mapKapitalBankOrderStatus maps success statuses correctly", () => {
  assert.equal(mapKapitalBankOrderStatus("paid"), "succeeded");
  assert.equal(mapKapitalBankOrderStatus("authorized"), "succeeded");
  assert.equal(mapKapitalBankOrderStatus("closed"), "succeeded");
  assert.equal(mapKapitalBankOrderStatus("FullyPaid"), "succeeded");
});

test("mapKapitalBankOrderStatus maps cancel statuses correctly", () => {
  assert.equal(mapKapitalBankOrderStatus("cancelled"), "cancelled");
  assert.equal(mapKapitalBankOrderStatus("refunded"), "cancelled");
  assert.equal(mapKapitalBankOrderStatus("Rejected"), "cancelled");
});

test("mapKapitalBankOrderStatus never treats partial payment as success", () => {
  // Both the normalized and raw spellings must resolve to a non-succeeded status
  // so a partially paid order never grants entitlement.
  assert.equal(mapKapitalBankOrderStatus("partiallypaid"), "failed");
  assert.equal(mapKapitalBankOrderStatus("Partially paid"), "failed");
  assert.equal(mapKapitalBankOrderStatus("PartiallyPaid"), "failed");
});

test("toKapitalBankInternalStatus fallback mapping remains predictable", () => {
  assert.equal(toKapitalBankInternalStatus("success"), "succeeded");
  assert.equal(toKapitalBankInternalStatus("cancelled"), "cancelled");
  assert.equal(toKapitalBankInternalStatus("unknown"), "failed");
});

function withNodeEnv<T>(value: string, fn: () => Promise<T> | T): Promise<T> {
  const env = process.env as Record<string, string | undefined>;
  const previous = env.NODE_ENV;
  env.NODE_ENV = value;
  return Promise.resolve()
    .then(fn)
    .finally(() => {
      env.NODE_ENV = previous;
    });
}

test("production: mock rejimli ödəniş ?status=ok ilə yekunlaşmır", async () => {
  await withNodeEnv("production", async () => {
    await assert.rejects(
      resolveKapitalBankPaymentStatus({
        fallbackStatus: "ok",
        providerPayload: { mode: "mock" } as never
      })
    );
    await assert.rejects(
      resolveKapitalBankPaymentStatus({ fallbackStatus: "success", providerPayload: undefined })
    );
  });
});

test("production: live olmayan ödəniş webhook-u rədd edilir", async () => {
  await withNodeEnv("production", () => {
    const result = verifyKapitalBankWebhookSignature({
      rawBody: "{}",
      signature: null,
      providerPayload: { mode: "mock" } as never
    });
    assert.equal(result.ok, false);
  });
});

test("production: live ödəniş bank sifariş ID-si olmadan yekunlaşmır", async () => {
  await withNodeEnv("production", async () => {
    await assert.rejects(
      resolveKapitalBankPaymentStatus({
        fallbackStatus: "ok",
        providerPayload: { mode: "live" } as never
      })
    );
  });
});

test("development: mock rejimdə fallback status hələ də işləyir", async () => {
  await withNodeEnv("development", async () => {
    const resolved = await resolveKapitalBankPaymentStatus({
      fallbackStatus: "ok",
      providerPayload: { mode: "mock" } as never
    });
    assert.equal(resolved.status, "succeeded");
    assert.equal(resolved.verification, "fallback");
  });
});
