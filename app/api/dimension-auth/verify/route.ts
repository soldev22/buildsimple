import { dimensionSessionCookie } from "@/lib/server/dimension-auth";
import {
  consumeMagicLinkToken,
  createDimensionSession,
} from "@/lib/server/dimension-store";
import { NextResponse } from "next/server";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const token = url.searchParams.get("token");
  if (!token || token.length > 200) {
    return NextResponse.redirect(new URL("/plan-project?auth=invalid", url));
  }

  try {
    const identity = await consumeMagicLinkToken(token);
    if (!identity) {
      return NextResponse.redirect(new URL("/plan-project?auth=invalid", url));
    }
    const sessionToken = await createDimensionSession(identity);
    const response = NextResponse.redirect(
      new URL("/plan-project?auth=success", url),
    );
    response.cookies.set(dimensionSessionCookie, sessionToken, {
      httpOnly: true,
      maxAge: 30 * 24 * 60 * 60,
      path: "/",
      sameSite: "lax",
      secure: url.protocol === "https:",
    });
    return response;
  } catch (error) {
    console.error("Dimension sign-in verification failed.", error);
    return NextResponse.redirect(new URL("/plan-project?auth=error", url));
  }
}
