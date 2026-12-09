import { auth } from "@/auth";
import { cookies } from "next/headers";
import {
  getDimensionSession,
  type DimensionSession,
} from "./dimension-store";

export const dimensionSessionCookie = "buildsimple_dimensions_session";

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

  const token = (await cookies()).get(dimensionSessionCookie)?.value;
  if (!token) {
    return null;
  }
  return getDimensionSession(token);
}
