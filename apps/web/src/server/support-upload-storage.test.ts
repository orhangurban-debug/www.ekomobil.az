import test from "node:test";
import assert from "node:assert/strict";
import { decodeProxyPath, isAllowedBlobUrlForFolder } from "./support-upload-storage";

const enc = (url: string) => Buffer.from(url, "utf8").toString("base64url");
const HOST = "https://abc123.private.blob.vercel-storage.com";

test("eyni qovluqdakı blob URL qəbul edilir", () => {
  const url = `${HOST}/listing-images/0b6c1f0e-1234-4c1a-9d1e-1a2b3c4d5e6f-photo.jpg`;
  const decoded = decodeProxyPath(["listing-images", enc(url)]);
  assert.equal(decoded.invalid, undefined);
  assert.equal(decoded.blobUrl, url);
});

test("public qovluq adı ilə məxfi qovluqdakı fayl oxuna bilmir", () => {
  const url = `${HOST}/kyc-documents/0b6c1f0e-1234-4c1a-9d1e-1a2b3c4d5e6f-passport.pdf`;
  const decoded = decodeProxyPath(["listing-images", enc(url)]);
  assert.equal(decoded.invalid, true);
  assert.equal(decoded.blobUrl, null);
});

test("kənar host və traversal rədd edilir", () => {
  assert.equal(isAllowedBlobUrlForFolder("https://evil.example.com/listing-images/a.jpg", "listing-images"), false);
  assert.equal(isAllowedBlobUrlForFolder(`${HOST}/listing-images/%2e%2e/kyc/a.pdf`, "listing-images"), false);
  assert.equal(isAllowedBlobUrlForFolder(`http://abc.blob.vercel-storage.com/listing-images/a.jpg`, "listing-images"), false);
  assert.equal(isAllowedBlobUrlForFolder(`${HOST}.evil.com/listing-images/a.jpg`, "listing-images"), false);
});

test("lokal yolda '..' seqmenti rədd edilir", () => {
  assert.equal(decodeProxyPath(["listing-images", "..", "secret.txt"]).invalid, true);
});
