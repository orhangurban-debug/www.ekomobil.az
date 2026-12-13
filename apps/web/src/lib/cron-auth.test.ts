import test from "node:test";
import assert from "node:assert/strict";
import { isAuthorizedCronRequest, isCronSecretMissingInProduction } from "./cron-auth";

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

const req = (auth?: string) =>
  new Request("https://ekomobil.az/api/cron/close-auctions", {
    headers: auth ? { authorization: auth } : {}
  });

test("cron-auth: düzgün Bearer secret qəbul edilir, səhvi rədd edilir", () => {
  withEnv({ CRON_SECRET: "s3cret", NODE_ENV: "production" }, () => {
    assert.equal(isAuthorizedCronRequest(req("Bearer s3cret")), true);
    assert.equal(isAuthorizedCronRequest(req("Bearer wrong")), false);
    assert.equal(isAuthorizedCronRequest(req()), false);
    assert.equal(isCronSecretMissingInProduction(), false);
  });
});

test("cron-auth: production-da secret yoxdursa heç kim keçmir", () => {
  withEnv({ CRON_SECRET: undefined, NODE_ENV: "production" }, () => {
    assert.equal(isAuthorizedCronRequest(req("Bearer anything")), false);
    assert.equal(isCronSecretMissingInProduction(), true);
  });
});

test("cron-auth: lokal inkişafda secret olmadan icazə var", () => {
  withEnv({ CRON_SECRET: undefined, NODE_ENV: "development" }, () => {
    assert.equal(isAuthorizedCronRequest(req()), true);
  });
});
