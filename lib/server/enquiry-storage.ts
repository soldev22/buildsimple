import { createHash } from "node:crypto";
import {
  BlobSASPermissions,
  BlobServiceClient,
  generateBlobSASQueryParameters,
  SASProtocol,
} from "@azure/storage-blob";
import { getAzureCredential } from "./azure-credential";

let serviceClient: BlobServiceClient | undefined;

function configuredValue(name: string) {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Missing required storage configuration: ${name}`);
  }
  return value;
}

function getServiceClient() {
  if (!serviceClient) {
    serviceClient = new BlobServiceClient(
      configuredValue("AZURE_STORAGE_BLOB_ENDPOINT"),
      getAzureCredential(),
    );
  }
  return serviceClient;
}

function getContainerName() {
  return configuredValue("AZURE_STORAGE_CONTAINER");
}

function getAccountName() {
  return new URL(configuredValue("AZURE_STORAGE_BLOB_ENDPOINT")).hostname.split(
    ".",
    1,
  )[0];
}

function safeFileName(fileName: string) {
  const sanitized = fileName
    .normalize("NFKD")
    .replace(/[^\w.-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 120);
  return sanitized || "project-photo";
}

function ownerPath(ownerIdentifier: string) {
  return createHash("sha256")
    .update(ownerIdentifier)
    .digest("hex")
    .slice(0, 32);
}

async function createSasUrl(
  blobName: string,
  permissions: string,
  validForMinutes: number,
) {
  const client = getServiceClient();
  const startsOn = new Date(Date.now() - 5 * 60 * 1_000);
  const expiresOn = new Date(Date.now() + validForMinutes * 60 * 1_000);
  const delegationKey = await client.getUserDelegationKey(startsOn, expiresOn);
  const sas = generateBlobSASQueryParameters(
    {
      blobName,
      containerName: getContainerName(),
      expiresOn,
      permissions: BlobSASPermissions.parse(permissions),
      protocol: SASProtocol.Https,
      startsOn,
    },
    delegationKey,
    getAccountName(),
  );
  const blobClient = client
    .getContainerClient(getContainerName())
    .getBlobClient(blobName);

  return `${blobClient.url}?${sas.toString()}`;
}

export async function createPhotoUploadUrl(
  ownerIdentifier: string,
  fileName: string,
) {
  const blobName = `project-photos/${ownerPath(ownerIdentifier)}/${crypto.randomUUID()}/${safeFileName(fileName)}`;
  return {
    blobName,
    uploadUrl: await createSasUrl(blobName, "cw", 15),
  };
}

export function isOwnedProjectPhotoBlob(
  blobName: string,
  ownerIdentifier: string,
) {
  return blobName.startsWith(`project-photos/${ownerPath(ownerIdentifier)}/`);
}

export async function createDimensionUploadUrl(
  ownerIdentifier: string,
  projectId: string,
  photoId: string,
  fileName: string,
) {
  const owner = ownerPath(ownerIdentifier);
  const blobName = `dimension-projects/${owner}/${projectId}/${photoId}-${safeFileName(fileName)}`;
  return {
    blobName,
    uploadUrl: await createSasUrl(blobName, "cw", 15),
  };
}

export async function uploadProjectReport(
  email: string,
  enquiryId: string,
  report: Uint8Array,
) {
  const owner = ownerPath(email);
  const blobName = `saved-projects/${owner}/${enquiryId}/project-report.pdf`;
  await getServiceClient()
    .getContainerClient(getContainerName())
    .getBlockBlobClient(blobName)
    .uploadData(report, {
      blobHTTPHeaders: { blobContentType: "application/pdf" },
    });
  return blobName;
}

export function createPhotoReadUrl(blobName: string) {
  return createSasUrl(blobName, "r", (6 * 24 + 23) * 60);
}

export function createDimensionReadUrl(blobName: string) {
  return createSasUrl(blobName, "r", 60);
}

export async function deleteDimensionBlob(blobName: string) {
  await getServiceClient()
    .getContainerClient(getContainerName())
    .deleteBlob(blobName, { deleteSnapshots: "include" });
}

export async function deleteBlobIfExists(blobName: string) {
  await getServiceClient()
    .getContainerClient(getContainerName())
    .getBlockBlobClient(blobName)
    .deleteIfExists({ deleteSnapshots: "include" });
}

export async function downloadPhoto(blobName: string) {
  const response = await getServiceClient()
    .getContainerClient(getContainerName())
    .getBlockBlobClient(blobName)
    .download();
  const chunks: Buffer[] = [];

  if (!response.readableStreamBody) {
    throw new Error("The project photo could not be downloaded.");
  }

  for await (const chunk of response.readableStreamBody) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }

  return Buffer.concat(chunks);
}
