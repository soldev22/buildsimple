import { createHash, randomBytes } from "node:crypto";
import { TableClient } from "@azure/data-tables";
import { getAzureCredential } from "./azure-credential";

export type DimensionRole = "builder" | "client" | "platformAdministrator";

export type DimensionSession = {
  email: string;
  role: DimensionRole;
  tenantId: string;
  subject?: string;
};

type StoredToken = {
  partitionKey: string;
  rowKey: string;
  email: string;
  role: DimensionRole;
  tenantId: string;
  expiresAt: string;
};

type StoredSession = StoredToken;

const magicLinkLifetimeMs = 15 * 60 * 1_000;
const sessionLifetimeMs = 30 * 24 * 60 * 60 * 1_000;
let tableClient: TableClient | undefined;

function configuredValue(name: string) {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Missing required dimension storage configuration: ${name}`);
  }
  return value;
}

function defaultTenantId() {
  return process.env.BUILDSIMPLE_DEFAULT_TENANT_ID?.trim() || "soldev-ltd";
}

function getTableClient() {
  if (!tableClient) {
    const blobEndpoint = new URL(configuredValue("AZURE_STORAGE_BLOB_ENDPOINT"));
    const accountName = blobEndpoint.hostname.split(".", 1)[0];
    tableClient = new TableClient(
      `${blobEndpoint.protocol}//${accountName}.table.core.windows.net`,
      process.env.AZURE_STORAGE_DIMENSIONS_TABLE?.trim() || "dimensions",
      getAzureCredential(),
    );
  }
  return tableClient;
}

function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

function createToken() {
  return randomBytes(32).toString("base64url");
}

function isNotFound(error: unknown) {
  return (
    typeof error === "object" &&
    error !== null &&
    "statusCode" in error &&
    (error as { statusCode?: number }).statusCode === 404
  );
}

async function getEntity<T extends object>(
  partitionKey: string,
  rowKey: string,
) {
  try {
    return await getTableClient().getEntity<T>(partitionKey, rowKey);
  } catch (error) {
    if (isNotFound(error)) {
      return null;
    }
    throw error;
  }
}

export async function createMagicLinkToken(
  email: string,
  role: DimensionRole,
) {
  const token = createToken();
  const entity: StoredToken = {
    partitionKey: "dimension-magic-links",
    rowKey: hashToken(token),
    email,
    role,
    tenantId: defaultTenantId(),
    expiresAt: new Date(Date.now() + magicLinkLifetimeMs).toISOString(),
  };
  await getTableClient().createEntity(entity);
  return token;
}

export async function consumeMagicLinkToken(token: string) {
  const rowKey = hashToken(token);
  const entity = await getEntity<StoredToken>("dimension-magic-links", rowKey);
  if (!entity) {
    return null;
  }
  await getTableClient().deleteEntity("dimension-magic-links", rowKey);
  if (new Date(entity.expiresAt).getTime() <= Date.now()) {
    return null;
  }
  return {
    email: entity.email,
    role: entity.role,
    tenantId: entity.tenantId || defaultTenantId(),
  };
}

export async function createDimensionSession(session: DimensionSession) {
  const token = createToken();
  const entity: StoredSession = {
    partitionKey: "dimension-sessions",
    rowKey: hashToken(token),
    email: session.email,
    role: session.role,
    tenantId: session.tenantId,
    expiresAt: new Date(Date.now() + sessionLifetimeMs).toISOString(),
  };
  await getTableClient().createEntity(entity);
  return token;
}

export async function getDimensionSession(token: string) {
  const entity = await getEntity<StoredSession>(
    "dimension-sessions",
    hashToken(token),
  );
  if (!entity || new Date(entity.expiresAt).getTime() <= Date.now()) {
    return null;
  }
  return {
    email: entity.email,
    role: entity.role,
    tenantId: entity.tenantId || defaultTenantId(),
  };
}

export async function deleteDimensionSession(token: string) {
  const rowKey = hashToken(token);
  const entity = await getEntity<StoredSession>("dimension-sessions", rowKey);
  if (entity) {
    await getTableClient().deleteEntity("dimension-sessions", rowKey);
  }
}
