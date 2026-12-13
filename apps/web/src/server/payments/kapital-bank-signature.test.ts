import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import {
  signInternalCallback,
  verifyInternalCallbackSignature,
  verifyKapitalBankWebhookSignature
} from "./kapital-bank-callback";

function withEnv<T>(vars: Record<string, string | undefined>, fn: () => T): T {
  const env = process.env as Record<string, string | undefined>;
  const previous: Record<string, string | undefined> = {};
  for (const [key, value] of Object.entries(vars)) {
    previous[key] = env[key];
    if (value === undefined) delete env[key];
    else env[key] = value;
  }
  try {
    return fn();
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete env[key];
      else env[key] = value;
    }
  }
}

const birPayLive = { mode: "live", providerHost: "api.birpay.az" } as never;
const body = JSON.stringify({ orderId: "123", status: "FullyPaid" });

test("daxili callback imzası: düzgün imza keçir, başqa status/ödəniş üçün imza keçmir", () => {
  withEnv({ AUTH_SECRET: "auth-secret", NODE_ENV: "production" }, () => {
    const sig = signInternalCallback("pay-1", "succeeded");
    assert.equal(verifyInternalCallbackSignature({ paymentId: "pay-1", status: "succeeded", signature: sig }).ok, true);
    assert.equal(verifyInternalCallbackSignature({ paymentId: "pay-1", status: "failed", signature: sig }).ok, false);
    assert.equal(verifyInternalCallbackSignature({ paymentId: "pay-2", status: "succeeded", signature: sig }).ok, false);
    assert.equal(verifyInternalCallbackSignature({ paymentId: "pay-1", status: "succeeded", signature: null }).ok, false);
    assert.equal(verifyInternalCallbackSignature({ paymentId: "pay-1", status: "succeeded", signature: "abc" }).ok, false);
  });
});

test("daxili callback imzası: production-da AUTH_SECRET yoxdursa rədd edilir", () => {
  withEnv({ AUTH_SECRET: undefined, NODE_ENV: "production" }, () => {
    assert.equal(verifyInternalCallbackSignature({ paymentId: "p", status: "succeeded", signature: "00" }).ok, false);
  });
});

test("BirPay webhook: hex və base64 HMAC imzası qəbul edilir", () => {
  withEnv({ KAPITAL_BANK_SECRET: "bank-secret", NODE_ENV: "production" }, () => {
    const digest = createHmac("sha256", "bank-secret").update(body, "utf8").digest();
    for (const signature of [digest.toString("hex"), digest.toString("base64"), `sha256=${digest.toString("base64")}`]) {
      assert.equal(
        verifyKapitalBankWebhookSignature({ rawBody: body, signature, providerPayload: birPayLive }).ok,
        true,
        signature
      );
    }
  });
});

test("BirPay webhook: dəyişdirilmiş body, səhv secret və imzasız sorğu rədd edilir", () => {
  withEnv({ KAPITAL_BANK_SECRET: "bank-secret", NODE_ENV: "production" }, () => {
    const signature = createHmac("sha256", "bank-secret").update(body, "utf8").digest("hex");
    const tampered = body.replace("FullyPaid", "Refunded");
    assert.equal(verifyKapitalBankWebhookSignature({ rawBody: tampered, signature, providerPayload: birPayLive }).ok, false);
    const wrongKey = createHmac("sha256", "other").update(body, "utf8").digest("hex");
    assert.equal(verifyKapitalBankWebhookSignature({ rawBody: body, signature: wrongKey, providerPayload: birPayLive }).ok, false);
    assert.equal(verifyKapitalBankWebhookSignature({ rawBody: body, signature: null, providerPayload: birPayLive }).ok, false);
  });
});

test("BirPay webhook: KAPITAL_BANK_SECRET yoxdursa rədd edilir", () => {
  withEnv({ KAPITAL_BANK_SECRET: undefined, NODE_ENV: "production" }, () => {
    assert.equal(
      verifyKapitalBankWebhookSignature({ rawBody: body, signature: "00", providerPayload: birPayLive }).ok,
      false
    );
  });
});
