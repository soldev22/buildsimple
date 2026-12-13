import { CosmosClient, type Container } from "@azure/cosmos";
import { getAzureCredential } from "./azure-credential";

type CosmosContainers = {
  tenants: Container;
  projects: Container;
  activity: Container;
  costRecords: Container;
};

let client: CosmosClient | undefined;
let containers: CosmosContainers | undefined;

function configuredValue(name: string) {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Missing required Cosmos DB configuration: ${name}`);
  }
  return value;
}

export function getCosmosContainers(): CosmosContainers {
  if (!client) {
    client = new CosmosClient({
      endpoint: configuredValue("AZURE_COSMOS_ENDPOINT"),
      aadCredentials: getAzureCredential(),
      userAgentSuffix: "BuildSimple",
    });
  }
  if (!containers) {
    const database = client.database(
      process.env.AZURE_COSMOS_DATABASE?.trim() || "buildsimple",
    );
    containers = {
      tenants: database.container("tenants"),
      projects: database.container("projects"),
      activity: database.container("activity"),
      costRecords: database.container(
        process.env.AZURE_COSMOS_COSTS_CONTAINER?.trim() || "costRecords",
      ),
    };
  }
  return containers;
}

export function getDefaultTenantId() {
  return process.env.BUILDSIMPLE_DEFAULT_TENANT_ID?.trim() || "soldev-ltd";
}
