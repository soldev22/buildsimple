import {
  dimensionSessionCookie,
  requireDimensionSession,
} from "@/lib/server/dimension-auth";
import { deleteDimensionSession } from "@/lib/server/dimension-store";
import { reviewAccessCookie } from "@/lib/review-access-token";
import { cookies } from "next/headers";

export async function GET() {
  const session = await requireDimensionSession();
  return Response.json({ session: session?.subject ? session : null });
}

export async function DELETE(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin) {
    return Response.json({ error: "The sign-out request is not allowed." }, { status: 403 });
  }
  const cookieStore = await cookies();
  const token = cookieStore.get(dimensionSessionCookie)?.value;
  if (token) {
    await deleteDimensionSession(token);
  }
  cookieStore.delete(dimensionSessionCookie);
  cookieStore.delete(reviewAccessCookie);
  return Response.json({ signedOut: true });
}
