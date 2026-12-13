import { listAccountRecords } from "@/lib/server/account-store";
import { requireDimensionSession } from "@/lib/server/dimension-auth";

export async function GET() {
  const session = await requireDimensionSession();
  if (!session) {
    return Response.json(
      { error: "Sign in before viewing accounts." },
      { status: 401 },
    );
  }
  if (session.role !== "platformAdministrator") {
    return Response.json(
      { error: "Only a platform administrator can view accounts." },
      { status: 403 },
    );
  }

  try {
    const accounts = await listAccountRecords(session.tenantId);
    return Response.json({
      accounts: accounts.map((account) => ({
        id: account.id,
        email: account.email,
        displayName: account.displayName,
        role: account.role,
        firstSeenAt: account.firstSeenAt,
        lastSeenAt: account.lastSeenAt,
      })),
    });
  } catch (error) {
    console.error("Unable to list BuildSimple accounts.", error);
    return Response.json(
      { error: "Accounts are temporarily unavailable." },
      { status: 503 },
    );
  }
}
