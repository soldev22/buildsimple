import { createHash } from "node:crypto";
import { getCosmosContainers, getDefaultTenantId } from "./cosmos";
import type { DimensionRole } from "./dimension-store";

export type AccountRecord = {
  id: string;
  type: "account";
  schemaVersion: 1;
  tenantId: string;
  subject: string;
  email: string;
  displayName: string | null;
  role: DimensionRole;
  firstSeenAt: string;
  lastSeenAt: string;
};

function accountId(subject: string) {
  return `account-${createHash("sha256").update(subject).digest("hex")}`;
}

export async function recordAccountSignIn(input: {
  subject: string;
  email: string;
  displayName: string | null;
  role: DimensionRole;
}) {
  const tenantId = getDefaultTenantId();
  const id = accountId(input.subject);
  const now = new Date().toISOString();
  const container = getCosmosContainers().activity;
  let existing: AccountRecord | undefined;
  try {
    const { resource } = await container
      .item(id, tenantId)
      .read<AccountRecord>();
    existing = resource;
  } catch (error) {
    if (
      !error ||
      typeof error !== "object" ||
      !("code" in error) ||
      error.code !== 404
    ) {
      throw error;
    }
  }

  const document: AccountRecord = {
    id,
    type: "account",
    schemaVersion: 1,
    tenantId,
    subject: input.subject,
    email: input.email.trim().toLowerCase(),
    displayName: input.displayName?.trim() || null,
    role: input.role,
    firstSeenAt: existing?.firstSeenAt ?? now,
    lastSeenAt: now,
  };
  await container.items.upsert(document);
  return document;
}

export async function listAccountRecords(tenantId: string) {
  const { resources } = await getCosmosContainers()
    .activity.items.query<AccountRecord>(
      {
        query:
          "SELECT * FROM c WHERE c.type = @type ORDER BY c.lastSeenAt DESC",
        parameters: [{ name: "@type", value: "account" }],
      },
      { partitionKey: tenantId },
    )
    .fetchAll();
  return resources;
}
