import { type OperationInput } from "@azure/cosmos";
import {
  type CostRecordInput,
  type CostRecordStatus,
} from "@/lib/cost-record";
import { getCosmosContainers } from "./cosmos";

type CostRecordDocument = Omit<CostRecordInput, "recordId"> & {
  id: string;
  type: "costRecord";
  schemaVersion: 1;
  tenantId: string;
  importedBy: string;
  importedAt: string;
};

export async function importCostRecords(input: {
  tenantId: string;
  importerEmail: string;
  records: CostRecordInput[];
}) {
  if (input.records.length < 1 || input.records.length > 100) {
    throw new Error("A cost-record import must contain 1-100 records.");
  }
  const importedAt = new Date().toISOString();
  const operations: OperationInput[] = input.records.map(
    ({ recordId, ...record }) => ({
      operationType: "Upsert",
      resourceBody: {
        ...record,
        id: recordId,
        type: "costRecord",
        schemaVersion: 1,
        tenantId: input.tenantId,
        importedBy: input.importerEmail.trim().toLowerCase(),
        importedAt,
      } satisfies CostRecordDocument,
    }),
  );
  const response = await getCosmosContainers().costRecords.items.batch(
    operations,
    input.tenantId,
  );
  if (
    response.code === undefined ||
    response.code < 200 ||
    response.code >= 300 ||
    !response.result ||
    response.result.some(
      (operation) =>
        operation.statusCode < 200 || operation.statusCode >= 300,
    )
  ) {
    throw new Error("Cosmos DB rejected the transactional cost-record import.");
  }
  return {
    imported: input.records.length,
    verified: input.records.filter((record) => record.status === "verified")
      .length,
    draft: input.records.filter((record) => record.status === "draft").length,
    retired: input.records.filter((record) => record.status === "retired")
      .length,
  } satisfies Record<CostRecordStatus | "imported", number>;
}

export async function listVerifiedCostRecords(
  tenantId: string,
  projectType: string,
) {
  const { resources } = await getCosmosContainers()
    .costRecords.items.query<CostRecordDocument>(
      {
        query:
          "SELECT * FROM c WHERE c.type = @type AND c.status = @status AND c.projectType = @projectType ORDER BY c.effectiveFrom DESC",
        parameters: [
          { name: "@type", value: "costRecord" },
          { name: "@status", value: "verified" },
          { name: "@projectType", value: projectType },
        ],
      },
      { partitionKey: tenantId },
    )
    .fetchAll();
  return resources.map((record) => ({
    recordId: record.id,
    projectType: record.projectType,
    workPackage: record.workPackage,
    description: record.description,
    unit: record.unit,
    lowRate: record.lowRate,
    highRate: record.highRate,
    labourRate: record.labourRate,
    materialRate: record.materialRate,
    specificationLevel: record.specificationLevel,
    region: record.region,
    effectiveFrom: record.effectiveFrom,
    sourceType: record.sourceType,
    sourceName: record.sourceName,
    sourceReference: record.sourceReference,
    reviewer: record.reviewer,
    notes: record.notes,
    exclusions: record.exclusions,
  }));
}
