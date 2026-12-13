import assert from "node:assert/strict";
import test from "node:test";
import {
  calculateCostEstimate,
  calculateMidpointEstimate,
  parseCostEstimate,
} from "./cost-estimate.ts";

const estimateInput = {
  basis: "Economical materials while retaining the complete client brief.",
  regionAdjustment: "Typical North West England rates.",
  items: [
    {
      category: "Architect and design",
      description: "Measured survey and coordinated design.",
      low: 4_000,
      high: 6_000,
      costType: "other",
    },
    {
      category: "Strip-out",
      description: "Remove existing finishes and dispose of waste.",
      low: 2_000,
      high: 3_000,
      costType: "labour",
    },
    {
      category: "Construction",
      description: "Complete the specified building work.",
      low: 20_000,
      high: 30_000,
      costType: "labour",
    },
  ],
  contingencyPercent: 10,
  vatRate: 20,
  assumptions: ["No hidden structural defects are discovered."],
  tasks: [
    { description: "Prepare and strip out the work area.", labourDays: 1.2 },
  ],
  materials: [
    { name: "Plasterboard", quantity: 42.5, unit: "m2", orderQuantity: 45 },
  ],
};

test("calculates estimate additions and totals deterministically", () => {
  const estimate = calculateCostEstimate(estimateInput);

  assert.equal(estimate.subtotalLow, 26_000);
  assert.equal(estimate.subtotalHigh, 39_000);
  assert.equal(estimate.contingencyLow, 2_600);
  assert.equal(estimate.contingencyHigh, 3_900);
  assert.equal(estimate.vatLow, 5_720);
  assert.equal(estimate.vatHigh, 8_580);
  assert.equal(estimate.totalLow, 34_320);
  assert.equal(estimate.totalHigh, 51_480);
});

test("rejects inverted or implausibly large work-package ranges", () => {
  assert.equal(
    parseCostEstimate({
      ...estimateInput,
      items: [
        ...estimateInput.items.slice(0, 2),
        { ...estimateInput.items[2], low: 40_000, high: 30_000 },
      ],
    }),
    null,
  );
  assert.equal(
    parseCostEstimate({
      ...estimateInput,
      items: [
        ...estimateInput.items.slice(0, 2),
        { ...estimateInput.items[2], high: 60_000_000 },
      ],
    }),
    null,
  );
});

test("calculates one initial estimate at each work-package midpoint", () => {
  const estimate = calculateCostEstimate({
    ...estimateInput,
    items: [
      { category: "A", description: "A", low: 10_000, high: 14_000, costType: "labour" },
      { category: "B", description: "B", low: 20_000, high: 28_000, costType: "materials" },
      { category: "C", description: "C", low: 4_000, high: 8_000, costType: "other" },
    ],
  });
  const midpoint = calculateMidpointEstimate(estimate);

  assert.deepEqual(
    midpoint.items.map((item) => item.amount),
    [12_000, 24_000, 6_000],
  );
  assert.equal(midpoint.subtotal, 42_000);
  assert.equal(midpoint.contingency, 4_200);
  assert.equal(midpoint.vat, 9_240);
  assert.equal(midpoint.total, 55_440);
  assert.equal(midpoint.labour, 12_000);
  assert.equal(midpoint.materials, 24_000);
  assert.equal(midpoint.labourDays, 1.2);
});

test("requires task durations in tenths of a day and whole order quantities", () => {
  const estimate = parseCostEstimate({
    ...estimateInput,
    tasks: [
      { description: "Install floor insulation.", labourDays: 1.25 },
    ],
  });
  assert.equal(estimate, null);

  const valid = parseCostEstimate({
    ...estimateInput,
    materials: [
      {
        name: "Insulation board",
        quantity: 18.2,
        unit: "sheet",
        orderQuantity: 18.1,
      },
    ],
  });
  assert.equal(valid.materials[0].orderQuantity, 19);
});
