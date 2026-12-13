import assert from "node:assert/strict";
import test from "node:test";
import {
  createReviewAccessToken,
  verifyReviewAccessToken,
} from "./review-access-token.ts";

const secret = "a".repeat(40);
const day = 24 * 60 * 60 * 1_000;

test("accepts a valid review token until it expires", () => {
  const now = Date.UTC(2026, 11, 13);
  const { token, grant } = createReviewAccessToken(secret, 7 * day, now);
  assert.deepEqual(verifyReviewAccessToken(token, secret, now + day), grant);
  assert.equal(verifyReviewAccessToken(token, secret, now + 7 * day), null);
});

test("rejects tampered tokens, wrong secrets, and a missing secret", () => {
  const { token } = createReviewAccessToken(secret, day);
  const [payload, signature] = token.split(".");
  const forged = Buffer.from(
    JSON.stringify({ id: "f".repeat(24), expiresAt: 9_999_999_999 }),
  ).toString("base64url");
  assert.equal(verifyReviewAccessToken(`${forged}.${signature}`, secret), null);
  assert.equal(verifyReviewAccessToken(`${payload}.x${signature}`, secret), null);
  assert.equal(verifyReviewAccessToken(token, "b".repeat(40)), null);
  assert.equal(verifyReviewAccessToken(token, undefined), null);
  assert.equal(verifyReviewAccessToken(token, "short"), null);
});

test("refuses to create links without a strong secret or beyond 30 days", () => {
  assert.throws(() => createReviewAccessToken("short", day));
  assert.throws(() => createReviewAccessToken(secret, 31 * day));
});
