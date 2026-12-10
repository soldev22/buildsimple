import { createHash } from "node:crypto";
import { type SqlQuerySpec } from "@azure/cosmos";
import { getCosmosContainers, getDefaultTenantId } from "./cosmos";
import type { DimensionSession } from "./dimension-store";

export type DimensionProjectRecord = {
  id: string;
  enquiryId: string;
  tenantId: string;
  ownerId: string;
  ownerEmail: string;
  name: string;
  data: string;
  createdAt: string;
  updatedAt: string;
};

export type ProjectEnquiryRecord = {
  id: string;
  tenantId: string;
  ownerId: string;
  ownerEmail: string;
  name: string;
  projectType: string;
  location: string;
  data: string;
  reportBlobName: string;
  createdAt: string;
  updatedAt: string;
};

type ProjectDocument = {
  id: string;
  type: "project";
  schemaVersion: 1;
  tenantId: string;
  ownerId: string;
  ownerEmail: string;
  name: string;
  projectType: string;
  location: string;
  data: string;
  reportBlobName: string;
  createdAt: string;
  updatedAt: string;
};

type DimensionSetDocument = {
  id: string;
  type: "dimensionSet";
  schemaVersion: 1;
  tenantId: string;
  projectId: string;
  ownerId: string;
  ownerEmail: string;
  name: string;
  data: string;
  createdAt: string;
  updatedAt: string;
};

function ownerIdForEmail(email: string) {
  return createHash("sha256")
    .update(email.trim().toLowerCase())
    .digest("hex");
}

function sessionTenantId(session: DimensionSession) {
  return session.tenantId || getDefaultTenantId();
}

function sessionOwnerIds(session: DimensionSession) {
  const legacyOwnerId = ownerIdForEmail(session.email);
  return {
    primaryOwnerId: session.subject ?? legacyOwnerId,
    legacyOwnerId,
  };
}

function canAccessAllTenantProjects(session: DimensionSession) {
  return session.role !== "client";
}

function ownsDocument(session: DimensionSession, ownerId: string) {
  if (canAccessAllTenantProjects(session)) {
    return true;
  }
  const ownerIds = sessionOwnerIds(session);
  return (
    ownerId === ownerIds.primaryOwnerId || ownerId === ownerIds.legacyOwnerId
  );
}

function ownerQuery(type: ProjectDocument["type"] | DimensionSetDocument["type"], session: DimensionSession): SqlQuerySpec {
  const ownerIds = sessionOwnerIds(session);
  return {
    query:
      "SELECT * FROM c WHERE c.type = @type AND (c.ownerId = @primaryOwnerId OR c.ownerId = @legacyOwnerId) ORDER BY c.updatedAt DESC",
    parameters: [
      { name: "@type", value: type },
      { name: "@primaryOwnerId", value: ownerIds.primaryOwnerId },
      { name: "@legacyOwnerId", value: ownerIds.legacyOwnerId },
    ],
  };
}

async function queryDocuments<T>(
  query: SqlQuerySpec,
  tenantId: string,
): Promise<T[]> {
  const { resources } = await getCosmosContainers().projects.items
    .query<T>(query, { partitionKey: tenantId })
    .fetchAll();
  return resources;
}

export async function saveProjectEnquiry(input: {
  id: string;
  ownerId: string;
  ownerEmail: string;
  name: string;
  projectType: string;
  location: string;
  data: string;
  reportBlobName: string;
  tenantId?: string;
}) {
  const now = new Date().toISOString();
  const document: ProjectDocument = {
    id: input.id,
    type: "project",
    schemaVersion: 1,
    tenantId: input.tenantId || getDefaultTenantId(),
    ownerId: input.ownerId,
    ownerEmail: input.ownerEmail.trim().toLowerCase(),
    name: input.name,
    projectType: input.projectType,
    location: input.location,
    data: input.data,
    reportBlobName: input.reportBlobName,
    createdAt: now,
    updatedAt: now,
  };
  await getCosmosContainers().projects.items.create(document, {
    disableAutomaticIdGeneration: true,
  });
  return document;
}

export async function updateProjectEnquiry(
  session: DimensionSession,
  id: string,
  input: {
    name: string;
    projectType: string;
    location: string;
    data: string;
  },
) {
  const existing = await getProjectEnquiry(session, id);
  if (!existing) {
    return null;
  }
  const document: ProjectDocument = {
    ...existing,
    name: input.name,
    projectType: input.projectType,
    location: input.location,
    data: input.data,
    updatedAt: new Date().toISOString(),
  };
  await getCosmosContainers().projects.items.upsert(document);
  return document;
}

export async function deleteProjectEnquiry(
  session: DimensionSession,
  id: string,
) {
  const project = await getProjectEnquiry(session, id);
  if (!project) {
    return null;
  }
  await getCosmosContainers()
    .projects.item(id, sessionTenantId(session))
    .delete();
  return project;
}

export async function listProjectEnquiries(session: DimensionSession) {
  const tenantId = sessionTenantId(session);
  const query: SqlQuerySpec =
    canAccessAllTenantProjects(session)
      ? {
          query:
            "SELECT * FROM c WHERE c.type = @type ORDER BY c.updatedAt DESC",
          parameters: [{ name: "@type", value: "project" }],
        }
      : ownerQuery("project", session);
  return queryDocuments<ProjectDocument>(query, tenantId);
}

export async function getProjectEnquiry(
  session: DimensionSession,
  id: string,
) {
  const tenantId = sessionTenantId(session);
  try {
    const { resource } =
      await getCosmosContainers().projects.item(id, tenantId).read<ProjectDocument>();
    if (
      !resource ||
      resource.type !== "project" ||
      !ownsDocument(session, resource.ownerId)
    ) {
      return null;
    }
    return resource;
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      (error as { code?: number }).code === 404
    ) {
      return null;
    }
    throw error;
  }
}

export async function saveDimensionProject(
  session: DimensionSession,
  project: { id: string; enquiryId: string; name: string; data: string },
) {
  const enquiry = await getProjectEnquiry(session, project.enquiryId);
  if (!enquiry) {
    throw new Error("The selected BuildSimple project was not found.");
  }
  const tenantId = sessionTenantId(session);
  const item = getCosmosContainers().projects.item(project.id, tenantId);
  let existing: DimensionSetDocument | undefined;
  try {
    existing = (await item.read<DimensionSetDocument>()).resource;
  } catch (error) {
    if (
      typeof error !== "object" ||
      error === null ||
      !("code" in error) ||
      (error as { code?: number }).code !== 404
    ) {
      throw error;
    }
  }
  if (
    existing &&
    !ownsDocument(session, existing.ownerId)
  ) {
    throw new Error("The dimension set belongs to another client.");
  }

  const now = new Date().toISOString();
  const ownerIds = sessionOwnerIds(session);
  const document: DimensionSetDocument = {
    id: project.id,
    type: "dimensionSet",
    schemaVersion: 1,
    tenantId,
    projectId: project.enquiryId,
    ownerId: existing?.ownerId ?? ownerIds.primaryOwnerId,
    ownerEmail: existing?.ownerEmail ?? session.email,
    name: project.name,
    data: project.data,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };
  await getCosmosContainers().projects.items.upsert(document);
  return {
    ...document,
    enquiryId: document.projectId,
  };
}

export async function listDimensionProjects(session: DimensionSession) {
  const tenantId = sessionTenantId(session);
  const query: SqlQuerySpec =
    canAccessAllTenantProjects(session)
      ? {
          query:
            "SELECT * FROM c WHERE c.type = @type ORDER BY c.updatedAt DESC",
          parameters: [{ name: "@type", value: "dimensionSet" }],
        }
      : ownerQuery("dimensionSet", session);
  const documents = await queryDocuments<DimensionSetDocument>(query, tenantId);
  return documents.map((document) => ({
    ...document,
    enquiryId: document.projectId,
  }));
}

export async function getDimensionProject(
  session: DimensionSession,
  id: string,
) {
  const tenantId = sessionTenantId(session);
  try {
    const { resource } =
      await getCosmosContainers().projects.item(id, tenantId).read<DimensionSetDocument>();
    if (
      !resource ||
      resource.type !== "dimensionSet" ||
      !ownsDocument(session, resource.ownerId)
    ) {
      return null;
    }
    return {
      ...resource,
      enquiryId: resource.projectId,
    };
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      (error as { code?: number }).code === 404
    ) {
      return null;
    }
    throw error;
  }
}

export async function deleteDimensionProject(
  session: DimensionSession,
  id: string,
) {
  const project = await getDimensionProject(session, id);
  if (!project) {
    return null;
  }
  await getCosmosContainers()
    .projects.item(id, sessionTenantId(session))
    .delete();
  return project;
}
