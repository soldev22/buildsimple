import assert from "node:assert/strict";
import test from "node:test";
import {
  calculateCostEstimate,
  calculateEconomyTargetEstimate,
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
    },
    {
      category: "Strip-out",
      description: "Remove existing finishes and dispose of waste.",
      low: 2_000,
      high: 3_000,
    },
    {
      category: "Construction",
      description: "Complete the specified building work.",
      low: 20_000,
      high: 30_000,
    },
  ],
  contingencyPercent: 10,
  vatRate: 20,
  assumptions: ["No hidden structural defects are discovered."],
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

test("calculates one economy target at 75 percent of each midpoint", () => {
  const estimate = calculateCostEstimate({
    ...estimateInput,
    items: [
      { category: "A", description: "A", low: 10_000, high: 14_000 },
      { category: "B", description: "B", low: 20_000, high: 28_000 },
      { category: "C", description: "C", low: 4_000, high: 8_000 },
    ],
  });
  const target = calculateEconomyTargetEstimate(estimate);

  assert.deepEqual(
    target.items.map((item) => item.target),
    [9_000, 18_000, 4_500],
  );
  assert.equal(target.subtotal, 31_500);
  assert.equal(target.contingency, 3_150);
  assert.equal(target.vat, 6_930);
  assert.equal(target.total, 41_580);
});
