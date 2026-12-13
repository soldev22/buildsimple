export const costRecordCsvHeaders = [
  "recordId",
  "projectType",
  "workPackage",
  "description",
  "unit",
  "lowRate",
  "highRate",
  "labourRate",
  "materialRate",
  "specificationLevel",
  "region",
  "effectiveFrom",
  "vatRate",
  "sourceType",
  "sourceName",
  "sourceReference",
  "reviewer",
  "status",
  "notes",
  "exclusions",
] as const;

export type CostRecordStatus = "draft" | "verified" | "retired";
export type CostRecordUnit =
  | "m2"
  | "linear_m"
  | "item"
  | "day"
  | "hour"
  | "fixed_sum";
export type CostRecordSpecification =
  | "budget"
  | "standard"
  | "premium"
  | "not_applicable";
export type CostRecordSourceType =
  | "builder_quote"
  | "completed_project"
  | "supplier_price_list"
  | "labour_rate"
  | "licensed_dataset"
  | "other";

export type CostRecordInput = {
  recordId: string;
  projectType: string;
  workPackage: string;
  description: string;
  unit: CostRecordUnit;
  lowRate: number | null;
  highRate: number | null;
  labourRate: number | null;
  materialRate: number | null;
  specificationLevel: CostRecordSpecification;
  region: string;
  effectiveFrom: string | null;
  vatRate: number;
  sourceType: CostRecordSourceType;
  sourceName: string;
  sourceReference: string;
  reviewer: string;
  status: CostRecordStatus;
  notes: string;
  exclusions: string;
};

export type CostRecordCsvError = {
  row: number;
  field: string;
  message: string;
};

export type CostRecordCsvResult = {
  records: CostRecordInput[];
  errors: CostRecordCsvError[];
};

const units = new Set<CostRecordUnit>([
  "m2",
  "linear_m",
  "item",
  "day",
  "hour",
  "fixed_sum",
]);
const specifications = new Set<CostRecordSpecification>([
  "budget",
  "standard",
  "premium",
  "not_applicable",
]);
const sourceTypes = new Set<CostRecordSourceType>([
  "builder_quote",
  "completed_project",
  "supplier_price_list",
  "labour_rate",
  "licensed_dataset",
  "other",
]);
const statuses = new Set<CostRecordStatus>([
  "draft",
  "verified",
  "retired",
]);

function parseCsvRows(value: string) {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;

  for (let index = 0; index < value.length; index += 1) {
    const character = value[index];
    if (quoted) {
      if (character === '"') {
        if (value[index + 1] === '"') {
          field += '"';
          index += 1;
        } else {
          quoted = false;
        }
      } else {
        field += character;
      }
      continue;
    }

    if (character === '"' && field.length === 0) {
      quoted = true;
    } else if (character === ",") {
      row.push(field);
      field = "";
    } else if (character === "\n") {
      row.push(field.replace(/\r$/, ""));
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += character;
    }
  }

  if (quoted) {
    throw new Error("The CSV contains an unterminated quoted field.");
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field.replace(/\r$/, ""));
    rows.push(row);
  }
  return rows.filter((item) => item.some((cell) => cell.trim().length > 0));
}

function validDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.valueOf()) && date.toISOString().startsWith(value);
}

function addLengthError(
  errors: CostRecordCsvError[],
  row: number,
  field: string,
  value: string,
  maximum: number,
) {
  if (value.length > maximum) {
    errors.push({
      row,
      field,
      message: `Must be ${maximum.toLocaleString()} characters or fewer.`,
    });
  }
}

function parseOptionalRate(
  raw: string,
  row: number,
  field: string,
  errors: CostRecordCsvError[],
) {
  if (!raw) {
    return null;
  }
  const value = Number(raw);
  if (!Number.isFinite(value) || value < 0 || value > 10_000_000) {
    errors.push({
      row,
      field,
      message: "Must be a number from 0 to 10,000,000.",
    });
    return null;
  }
  return Math.round(value * 100) / 100;
}

export function parseCostRecordCsv(value: string): CostRecordCsvResult {
  if (!value.trim()) {
    return {
      records: [],
      errors: [{ row: 1, field: "file", message: "The CSV is empty." }],
    };
  }

  let rows: string[][];
  try {
    rows = parseCsvRows(value.replace(/^\uFEFF/, ""));
  } catch (error) {
    return {
      records: [],
      errors: [
        {
          row: 1,
          field: "file",
          message:
            error instanceof Error ? error.message : "The CSV is invalid.",
        },
      ],
    };
  }

  const header = rows[0]?.map((cell) => cell.trim()) ?? [];
  const missingHeaders = costRecordCsvHeaders.filter(
    (name) => !header.includes(name),
  );
  const unexpectedHeaders = header.filter(
    (name) =>
      !costRecordCsvHeaders.includes(
        name as (typeof costRecordCsvHeaders)[number],
      ),
  );
  const duplicateHeaders = header.filter(
    (name, index) => header.indexOf(name) !== index,
  );
  if (
    missingHeaders.length > 0 ||
    unexpectedHeaders.length > 0 ||
    duplicateHeaders.length > 0
  ) {
    const details = [
      missingHeaders.length > 0
        ? `Missing: ${missingHeaders.join(", ")}.`
        : "",
      unexpectedHeaders.length > 0
        ? `Unexpected: ${unexpectedHeaders.join(", ")}.`
        : "",
      duplicateHeaders.length > 0
        ? `Duplicated: ${[...new Set(duplicateHeaders)].join(", ")}.`
        : "",
    ]
      .filter(Boolean)
      .join(" ");
    return {
      records: [],
      errors: [
        {
          row: 1,
          field: "headers",
          message: `The CSV headers do not match the cost-record template. ${details}`,
        },
      ],
    };
  }

  if (rows.length === 1) {
    return {
      records: [],
      errors: [
        { row: 2, field: "file", message: "The CSV has no cost records." },
      ],
    };
  }
  if (rows.length > 101) {
    return {
      records: [],
      errors: [
        {
          row: 1,
          field: "file",
          message: "Import no more than 100 cost records at a time.",
        },
      ],
    };
  }

  const headerIndexes = new Map(
    header.map((name, index) => [name, index] as const),
  );
  const records: CostRecordInput[] = [];
  const errors: CostRecordCsvError[] = [];
  const seenIds = new Set<string>();

  for (let index = 1; index < rows.length; index += 1) {
    const rowNumber = index + 1;
    const row = rows[index];
    if (row.length !== header.length) {
      errors.push({
        row: rowNumber,
        field: "row",
        message: `Expected ${header.length} columns but found ${row.length}.`,
      });
      continue;
    }
    const cell = (name: (typeof costRecordCsvHeaders)[number]) =>
      (row[headerIndexes.get(name) ?? -1] ?? "").trim();

    const recordId = cell("recordId").toLowerCase();
    const projectType = cell("projectType");
    const workPackage = cell("workPackage");
    const description = cell("description");
    const unit = cell("unit") as CostRecordUnit;
    const specificationLevel = cell(
      "specificationLevel",
    ) as CostRecordSpecification;
    const region = cell("region");
    const effectiveFromRaw = cell("effectiveFrom");
    const vatRateRaw = cell("vatRate");
    const sourceType = cell("sourceType") as CostRecordSourceType;
    const sourceName = cell("sourceName");
    const sourceReference = cell("sourceReference");
    const reviewer = cell("reviewer");
    const status = cell("status") as CostRecordStatus;
    const notes = cell("notes");
    const exclusions = cell("exclusions");
    const rowErrorCount = errors.length;
    const lowRate = parseOptionalRate(
      cell("lowRate"),
      rowNumber,
      "lowRate",
      errors,
    );
    const highRate = parseOptionalRate(
      cell("highRate"),
      rowNumber,
      "highRate",
      errors,
    );
    const labourRate = parseOptionalRate(
      cell("labourRate"),
      rowNumber,
      "labourRate",
      errors,
    );
    const materialRate = parseOptionalRate(
      cell("materialRate"),
      rowNumber,
      "materialRate",
      errors,
    );
    const vatRate = Number(vatRateRaw);

    if (!/^[a-z0-9][a-z0-9-]{2,79}$/.test(recordId)) {
      errors.push({
        row: rowNumber,
        field: "recordId",
        message:
          "Use 3-80 lowercase letters, numbers, or hyphens, beginning with a letter or number.",
      });
    } else if (seenIds.has(recordId)) {
      errors.push({
        row: rowNumber,
        field: "recordId",
        message: "The record ID is duplicated in this file.",
      });
    }
    seenIds.add(recordId);

    for (const [field, text, maximum] of [
      ["projectType", projectType, 100],
      ["workPackage", workPackage, 160],
      ["description", description, 1_000],
      ["region", region, 120],
      ["sourceName", sourceName, 200],
      ["sourceReference", sourceReference, 300],
      ["reviewer", reviewer, 200],
      ["notes", notes, 1_000],
      ["exclusions", exclusions, 1_000],
    ] as const) {
      addLengthError(errors, rowNumber, field, text, maximum);
    }
    if (!projectType) {
      errors.push({
        row: rowNumber,
        field: "projectType",
        message: "Project type is required.",
      });
    }
    if (!workPackage) {
      errors.push({
        row: rowNumber,
        field: "workPackage",
        message: "Work package is required.",
      });
    }
    if (!description) {
      errors.push({
        row: rowNumber,
        field: "description",
        message: "Description is required.",
      });
    }
    if (!units.has(unit)) {
      errors.push({
        row: rowNumber,
        field: "unit",
        message: `Use one of: ${[...units].join(", ")}.`,
      });
    }
    if (!specifications.has(specificationLevel)) {
      errors.push({
        row: rowNumber,
        field: "specificationLevel",
        message: `Use one of: ${[...specifications].join(", ")}.`,
      });
    }
    if (!region) {
      errors.push({
        row: rowNumber,
        field: "region",
        message: "Region is required.",
      });
    }
    if (
      effectiveFromRaw &&
      !validDate(effectiveFromRaw)
    ) {
      errors.push({
        row: rowNumber,
        field: "effectiveFrom",
        message: "Use a real date in YYYY-MM-DD format.",
      });
    }
    if (
      !vatRateRaw ||
      !Number.isFinite(vatRate) ||
      vatRate < 0 ||
      vatRate > 20
    ) {
      errors.push({
        row: rowNumber,
        field: "vatRate",
        message: "VAT rate must be a number from 0 to 20.",
      });
    }
    if (!sourceTypes.has(sourceType)) {
      errors.push({
        row: rowNumber,
        field: "sourceType",
        message: `Use one of: ${[...sourceTypes].join(", ")}.`,
      });
    }
    if (!statuses.has(status)) {
      errors.push({
        row: rowNumber,
        field: "status",
        message: `Use one of: ${[...statuses].join(", ")}.`,
      });
    }
    if ((lowRate === null) !== (highRate === null)) {
      errors.push({
        row: rowNumber,
        field: "lowRate",
        message: "Provide both lowRate and highRate, or leave both empty.",
      });
    } else if (
      lowRate !== null &&
      highRate !== null &&
      highRate < lowRate
    ) {
      errors.push({
        row: rowNumber,
        field: "highRate",
        message: "High rate must be greater than or equal to low rate.",
      });
    }
    if (status === "verified") {
      if (lowRate === null || highRate === null) {
        errors.push({
          row: rowNumber,
          field: "status",
          message: "Verified records require low and high rates.",
        });
      }
      if (!effectiveFromRaw) {
        errors.push({
          row: rowNumber,
          field: "effectiveFrom",
          message: "Verified records require an effective date.",
        });
      }
      if (!sourceName || !sourceReference) {
        errors.push({
          row: rowNumber,
          field: "sourceName",
          message: "Verified records require a source name and reference.",
        });
      }
      if (!reviewer) {
        errors.push({
          row: rowNumber,
          field: "reviewer",
          message: "Verified records require a reviewer.",
        });
      }
    }

    if (errors.length === rowErrorCount) {
      records.push({
        recordId,
        projectType,
        workPackage,
        description,
        unit,
        lowRate,
        highRate,
        labourRate,
        materialRate,
        specificationLevel,
        region,
        effectiveFrom: effectiveFromRaw || null,
        vatRate: Math.round(vatRate * 100) / 100,
        sourceType,
        sourceName,
        sourceReference,
        reviewer,
        status,
        notes,
        exclusions,
      });
    }
  }

  return { records: errors.length > 0 ? [] : records, errors };
}
