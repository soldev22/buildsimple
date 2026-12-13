import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  costRecordCsvHeaders,
  parseCostRecordCsv,
} from "./cost-record.ts";

function row(overrides = {}) {
  const values = {
    recordId: "garage-floor-insulation",
    projectType: "Garage conversion",
    workPackage: "Floor insulation",
    description: "Install insulation suitable for the confirmed floor build-up.",
    unit: "m2",
    lowRate: "",
    highRate: "",
    labourRate: "",
    materialRate: "",
    specificationLevel: "standard",
    region: "UK",
    effectiveFrom: "",
    vatRate: "20",
    sourceType: "other",
    sourceName: "",
    sourceReference: "",
    reviewer: "",
    status: "draft",
    notes: "Awaiting professional pricing review.",
    exclusions: "",
    ...overrides,
  };
  return costRecordCsvHeaders
    .map((header) => {
      const value = String(values[header] ?? "");
      return `"${value.replaceAll('"', '""')}"`;
    })
    .join(",");
}

function csv(...rows) {
  return `${costRecordCsvHeaders.join(",")}\n${rows.join("\n")}`;
}

test("accepts incomplete rates only for draft cost records", () => {
  const result = parseCostRecordCsv(csv(row()));
  assert.deepEqual(result.errors, []);
  assert.equal(result.records.length, 1);
  assert.equal(result.records[0].status, "draft");
  assert.equal(result.records[0].lowRate, null);
});

test("requires pricing evidence before a record can be verified", () => {
  const result = parseCostRecordCsv(
    csv(row({ status: "verified" })),
  );
  assert.equal(result.records.length, 0);
  assert.deepEqual(
    result.errors.map((error) => error.field),
    ["status", "effectiveFrom", "sourceName", "reviewer"],
  );
});

test("parses a fully evidenced verified cost record", () => {
  const result = parseCostRecordCsv(
    csv(
      row({
        lowRate: "85.50",
        highRate: "110",
        labourRate: "40",
        materialRate: "55",
        effectiveFrom: "2026-12-01",
        sourceType: "builder_quote",
        sourceName: "Reviewed quotation set",
        sourceReference: "GCV-2026-12",
        reviewer: "Qualified estimator",
        status: "verified",
      }),
    ),
  );
  assert.deepEqual(result.errors, []);
  assert.equal(result.records[0].lowRate, 85.5);
  assert.equal(result.records[0].highRate, 110);
});

test("rejects duplicated IDs and inverted rate ranges", () => {
  const result = parseCostRecordCsv(
    csv(
      row({ lowRate: "120", highRate: "100" }),
      row({ workPackage: "Duplicate" }),
    ),
  );
  assert.equal(result.records.length, 0);
  assert.deepEqual(
    result.errors.map((error) => error.field),
    ["highRate", "recordId"],
  );
});

test("requires explicit VAT treatment", () => {
  const result = parseCostRecordCsv(csv(row({ vatRate: "" })));
  assert.equal(result.records.length, 0);
  assert.equal(result.errors[0].field, "vatRate");
});

test("the garage conversion starter template is importable as drafts", () => {
  const template = readFileSync(
    new URL("../public/templates/garage-conversion-cost-records.csv", import.meta.url),
    "utf8",
  );
  const result = parseCostRecordCsv(template);
  assert.deepEqual(result.errors, []);
  assert.equal(result.records.length, 20);
  assert.ok(result.records.every((record) => record.status === "draft"));
});
