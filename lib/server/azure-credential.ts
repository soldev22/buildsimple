import {
  ClientAssertionCredential,
  DefaultAzureCredential,
  ManagedIdentityCredential,
  type TokenCredential,
} from "@azure/identity";
import { getVercelOidcToken } from "@vercel/oidc";

let credential: TokenCredential | undefined;

export const AZURE_AI_SCOPE = "https://ai.azure.com/.default";

function requiredEnvironmentValue(name: string) {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Missing required Azure authentication configuration: ${name}`);
  }
  return value;
}

export function getAzureCredential() {
  if (!credential) {
    if (process.env.VERCEL) {
      credential = new ClientAssertionCredential(
        requiredEnvironmentValue("AZURE_TENANT_ID"),
        requiredEnvironmentValue("AZURE_CLIENT_ID"),
        () =>
          getVercelOidcToken({
            audience: "api://AzureADTokenExchange",
          }),
      );
    } else if (process.env.NODE_ENV === "production") {
      credential = process.env.AZURE_CLIENT_ID
        ? new ManagedIdentityCredential({
            clientId: process.env.AZURE_CLIENT_ID,
          })
        : new ManagedIdentityCredential();
    } else {
      credential = new DefaultAzureCredential();
    }
  }

  return credential;
}
