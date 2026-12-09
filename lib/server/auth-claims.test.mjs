import assert from "node:assert/strict";
import test from "node:test";
import {
  getEntraEmail,
  getExpectedEntraTenantId,
  mapEntraRole,
} from "./auth-claims.ts";

test("users without a privileged Entra role remain clients", () => {
  assert.equal(mapEntraRole([]), "client");
  assert.equal(mapEntraRole(["Client"]), "client");
  assert.equal(mapEntraRole(["builder"]), "client");
});

test("trusted Entra application roles map to staff roles", () => {
  assert.equal(mapEntraRole(["Builder"]), "builder");
  assert.equal(
    mapEntraRole(["Builder", "PlatformAdministrator"]),
    "platformAdministrator",
  );
});

test("verified identity email is normalized", () => {
  assert.equal(
    getEntraEmail({ preferred_username: " Client@Example.COM " }),
    "client@example.com",
  );
});

test("the expected tenant comes from the configured canonical issuer", () => {
  const previousIssuer = process.env.AUTH_MICROSOFT_ENTRA_ID_ISSUER;
  process.env.AUTH_MICROSOFT_ENTRA_ID_ISSUER =
    "https://00000000-0000-4000-8000-000000000000.ciamlogin.com/00000000-0000-4000-8000-000000000000/v2.0";
  try {
    assert.equal(
      getExpectedEntraTenantId(),
      "00000000-0000-4000-8000-000000000000",
    );
  } finally {
    if (previousIssuer === undefined) {
      delete process.env.AUTH_MICROSOFT_ENTRA_ID_ISSUER;
    } else {
      process.env.AUTH_MICROSOFT_ENTRA_ID_ISSUER = previousIssuer;
    }
  }
});
