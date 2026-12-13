import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const reviewAccessCookie = "buildsimple_review_session";
export const minimumReviewSecretLength = 32;
export const maximumReviewLinkDays = 30;

export type ReviewAccessGrant = {
  id: string;
  expiresAt: number;
};

function signature(payload: string, secret: string) {
  return createHmac("sha256", secret).update(payload).digest("base64url");
}

function usableSecret(secret: string | undefined) {
  const value = secret?.trim();
  return value && value.length >= minimumReviewSecretLength ? value : null;
}

export function createReviewAccessToken(
  secret: string | undefined,
  validForMs: number,
  now = Date.now(),
) {
  const key = usableSecret(secret);
  if (!key) {
    throw new Error(
      `REVIEW_LINK_SECRET must be at least ${minimumReviewSecretLength} characters.`,
    );
  }
  if (
    !Number.isFinite(validForMs) ||
    validForMs <= 0 ||
    validForMs > maximumReviewLinkDays * 24 * 60 * 60 * 1_000
  ) {
    throw new Error(
      `Review links must expire within ${maximumReviewLinkDays} days.`,
    );
  }
  const grant: ReviewAccessGrant = {
    id: randomBytes(12).toString("hex"),
    expiresAt: Math.floor((now + validForMs) / 1_000),
  };
  const payload = Buffer.from(JSON.stringify(grant)).toString("base64url");
  return { token: `${payload}.${signature(payload, key)}`, grant };
}

export function verifyReviewAccessToken(
  token: string | undefined,
  secret: string | undefined,
  now = Date.now(),
): ReviewAccessGrant | null {
  const key = usableSecret(secret);
  if (!key || !token || token.length > 512) {
    return null;
  }
  const [payload, supplied, extra] = token.split(".");
  if (!payload || !supplied || typeof extra !== "undefined") {
    return null;
  }
  const expected = Buffer.from(signature(payload, key));
  const actual = Buffer.from(supplied);
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
    return null;
  }
  try {
    const grant = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8"),
    ) as Partial<ReviewAccessGrant>;
    if (
      typeof grant.id !== "string" ||
      !/^[0-9a-f]{24}$/.test(grant.id) ||
      typeof grant.expiresAt !== "number" ||
      !Number.isInteger(grant.expiresAt) ||
      grant.expiresAt * 1_000 <= now
    ) {
      return null;
    }
    return { id: grant.id, expiresAt: grant.expiresAt };
  } catch {
    return null;
  }
}
