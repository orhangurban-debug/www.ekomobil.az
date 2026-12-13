import test from "node:test";
import assert from "node:assert/strict";
import { createSessionToken, verifySessionToken, verifySessionTokenWithRevocation } from "./auth";
import { requireApiRoles } from "./rbac";

// Testlər bazasız işləyir: DATABASE_URL yoxdursa sessiya ləğvi yoxlaması fail-open olur.
delete (process.env as Record<string, string | undefined>).DATABASE_URL;

const user = { id: "u-1", email: "user@example.com", role: "viewer" as const };

test("auth: yaradılan sessiya tokeni yoxlanılır", () => {
  const token = createSessionToken(user);
  assert.deepEqual(verifySessionToken(token), user);
});

test("auth: dəyişdirilmiş payload (rol yüksəltmə) rədd edilir", () => {
  const token = createSessionToken(user);
  const [payload, sig] = token.split(".");
  const decoded = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  decoded.user.role = "admin";
  const forged = `${Buffer.from(JSON.stringify(decoded)).toString("base64url")}.${sig}`;
  assert.equal(verifySessionToken(forged), null);
  assert.equal(verifySessionToken("garbage"), null);
  assert.equal(verifySessionToken(`${payload}.deadbeef`), null);
});

test("auth: müddəti bitmiş token rədd edilir", (t) => {
  const realNow = Date.now;
  const token = createSessionToken(user);
  t.after(() => {
    Date.now = realNow;
  });
  Date.now = () => realNow() + 13 * 60 * 60 * 1000;
  assert.equal(verifySessionToken(token), null);
});

test("auth: baza əlçatmaz olanda ləğv yoxlaması sessiyanı saxlayır (fail-open)", async () => {
  const token = createSessionToken(user);
  assert.deepEqual(await verifySessionTokenWithRevocation(token), user);
});

function requestWithToken(token?: string) {
  return new Request("https://ekomobil.az/api/x", {
    headers: token ? { cookie: `ekomobil_session=${encodeURIComponent(token)}` } : {}
  });
}

test("rbac: tokensiz 401, saxta tokenlə 401, səhv rolla 403, düzgün rolla keçir", async () => {
  const noToken = await requireApiRoles(requestWithToken(), ["admin"]);
  assert.equal(noToken.ok, false);
  if (!noToken.ok) assert.equal(noToken.response.status, 401);

  const forged = await requireApiRoles(requestWithToken("abc.def"), ["admin"]);
  assert.equal(forged.ok, false);
  if (!forged.ok) assert.equal(forged.response.status, 401);

  const viewerToken = createSessionToken(user);
  const wrongRole = await requireApiRoles(requestWithToken(viewerToken), ["admin", "support"]);
  assert.equal(wrongRole.ok, false);
  if (!wrongRole.ok) assert.equal(wrongRole.response.status, 403);

  const ok = await requireApiRoles(requestWithToken(viewerToken), ["viewer"]);
  assert.equal(ok.ok, true);
});
