import type { DimensionRole } from "./dimension-store";

const tenantIdPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function readClaim(claims: object, name: string) {
  return (claims as Record<string, unknown>)[name];
}

function readRequiredStringClaim(claims: object, name: string) {
  const value = readClaim(claims, name);
  if (typeof value !== "string" || !value.trim()) {
    throw new Error(`Microsoft Entra ID did not return a valid ${name} claim.`);
  }
  return value.trim();
}

export function getEntraSubject(claims: object) {
  return readRequiredStringClaim(claims, "sub");
}

export function getEntraTenantId(claims: object) {
  return readRequiredStringClaim(claims, "tid").toLowerCase();
}

export function getEntraEmail(claims: object) {
  const email = readClaim(claims, "email");
  const preferredUsername = readClaim(claims, "preferred_username");
  const value =
    typeof email === "string"
      ? email
      : typeof preferredUsername === "string"
        ? preferredUsername
        : "";
  if (!value.trim()) {
    throw new Error("Microsoft Entra ID did not return a verified email address.");
  }
  return value.trim().toLowerCase();
}

export function getEntraRoles(claims: object) {
  const roles = readClaim(claims, "roles");
  return Array.isArray(roles)
    ? roles.filter((role): role is string => typeof role === "string")
    : [];
}

export function mapEntraRole(roles: readonly string[]): DimensionRole {
  if (roles.includes("PlatformAdministrator")) {
    return "platformAdministrator";
  }
  if (roles.includes("Builder")) {
    return "builder";
  }
  return "client";
}

export function getExpectedEntraTenantId() {
  const issuer = process.env.AUTH_MICROSOFT_ENTRA_ID_ISSUER?.trim();
  if (!issuer) {
    throw new Error(
      "Missing required authentication configuration: AUTH_MICROSOFT_ENTRA_ID_ISSUER",
    );
  }

  const tenantId = new URL(issuer).pathname.split("/").filter(Boolean)[0];
  if (!tenantId || !tenantIdPattern.test(tenantId)) {
    throw new Error(
      "AUTH_MICROSOFT_ENTRA_ID_ISSUER must contain the customer tenant ID.",
    );
  }
  return tenantId.toLowerCase();
}
