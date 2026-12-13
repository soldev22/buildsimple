import { auth } from "@/auth";
import { cookies } from "next/headers";
import {
  reviewAccessCookie,
  verifyReviewAccessToken,
} from "@/lib/review-access-token";
import { getDefaultTenantId } from "./cosmos";
import {
  getDimensionSession,
  type DimensionSession,
} from "./dimension-store";

export const dimensionSessionCookie = "buildsimple_dimensions_session";

// Reviewer links sign in as an isolated client whose projects are scoped to the link.
function reviewSession(token: string | undefined): DimensionSession | null {
  const grant = verifyReviewAccessToken(token, process.env.REVIEW_LINK_SECRET);
  if (!grant) {
    return null;
  }
  return {
    subject: `review-link:${grant.id}`,
    email: `reviewer-${grant.id}@review.buildsimple.invalid`,
    role: "client",
    tenantId: getDefaultTenantId(),
  };
}

export async function requireDimensionSession(): Promise<DimensionSession | null> {
  const authSession = await auth();
  if (
    authSession?.user?.subject &&
    authSession.user.email &&
    authSession.user.tenantId
  ) {
    return {
      subject: authSession.user.subject,
      email: authSession.user.email,
      role: authSession.user.role,
      tenantId: authSession.user.tenantId,
    };
  }

  const cookieStore = await cookies();
  const reviewer = reviewSession(cookieStore.get(reviewAccessCookie)?.value);
  if (reviewer) {
    return reviewer;
  }

  const token = cookieStore.get(dimensionSessionCookie)?.value;
  if (!token) {
    return null;
  }
  return getDimensionSession(token);
}
