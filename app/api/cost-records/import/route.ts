import { parseCostRecordCsv } from "@/lib/cost-record";
import { requireDimensionSession } from "@/lib/server/dimension-auth";
import { importCostRecords } from "@/lib/server/cost-record-store";

const maximumCsvSize = 1024 * 1024;

function sameOrigin(request: Request) {
  return request.headers.get("origin") === new URL(request.url).origin;
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) {
    return Response.json(
      { error: "The cost-record import request is not allowed." },
      { status: 403 },
    );
  }
  const session = await requireDimensionSession();
  if (!session) {
    return Response.json(
      { error: "Sign in before importing cost records." },
      { status: 401 },
    );
  }
  if (
    session.role !== "builder" &&
    session.role !== "platformAdministrator"
  ) {
    return Response.json(
      { error: "Only a builder or platform administrator can import cost records." },
      { status: 403 },
    );
  }
  if (!request.headers.get("content-type")?.startsWith("text/csv")) {
    return Response.json(
      { error: "Upload the cost-record template as text/csv." },
      { status: 415 },
    );
  }
  const contentLength = Number(request.headers.get("content-length") ?? "0");
  if (
    Number.isFinite(contentLength) &&
    contentLength > maximumCsvSize
  ) {
    return Response.json(
      { error: "The cost-record CSV must be no larger than 1 MB." },
      { status: 413 },
    );
  }

  const csv = await request.text();
  if (new TextEncoder().encode(csv).byteLength > maximumCsvSize) {
    return Response.json(
      { error: "The cost-record CSV must be no larger than 1 MB." },
      { status: 413 },
    );
  }
  const parsed = parseCostRecordCsv(csv);
  if (parsed.errors.length > 0) {
    return Response.json(
      {
        error: "The cost-record CSV contains validation errors.",
        validationErrors: parsed.errors,
      },
      { status: 422 },
    );
  }

  try {
    return Response.json({
      success: true,
      ...(await importCostRecords({
        tenantId: session.tenantId,
        importerEmail: session.email,
        records: parsed.records,
      })),
    });
  } catch (error) {
    console.error("Unable to import BuildSimple cost records.", error);
    return Response.json(
      { error: "The cost records could not be imported." },
      { status: 503 },
    );
  }
}
