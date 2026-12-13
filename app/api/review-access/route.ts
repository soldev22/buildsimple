import {
  reviewAccessCookie,
  verifyReviewAccessToken,
} from "@/lib/review-access-token";
import { NextResponse } from "next/server";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const token = url.searchParams.get("token") ?? undefined;
  const grant = verifyReviewAccessToken(token, process.env.REVIEW_LINK_SECRET);
  if (!token || !grant) {
    return new NextResponse(
      "This review link is invalid or has expired. Ask the BuildSimple team for a new link.",
      { status: 403, headers: { "Content-Type": "text/plain; charset=utf-8" } },
    );
  }

  const response = NextResponse.redirect(new URL("/plan-project", url));
  response.headers.set("Referrer-Policy", "no-referrer");
  response.cookies.set(reviewAccessCookie, token, {
    httpOnly: true,
    maxAge: Math.max(1, grant.expiresAt - Math.floor(Date.now() / 1_000)),
    path: "/",
    sameSite: "lax",
    secure: url.protocol === "https:",
  });
  return response;
}
