// Usage: REVIEW_LINK_SECRET=... node scripts/create-review-link.mjs [days] [baseUrl]
import { createReviewAccessToken } from "../lib/review-access-token.ts";

const days = Number(process.argv[2] ?? "7");
const baseUrl = process.argv[3] ?? "https://buildsimple-seven.vercel.app";
const { token, grant } = createReviewAccessToken(
  process.env.REVIEW_LINK_SECRET,
  days * 24 * 60 * 60 * 1_000,
);
const link = new URL("/api/review-access", baseUrl);
link.searchParams.set("token", token);
console.log(link.toString());
console.error(
  `Reviewer ${grant.id} expires ${new Date(grant.expiresAt * 1_000).toISOString()}`,
);
