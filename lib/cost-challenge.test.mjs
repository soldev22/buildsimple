import assert from "node:assert/strict";
import test from "node:test";
import { calculateCostEstimate } from "./cost-estimate.ts";
import { parseCostChallengeScenario } from "./cost-challenge.ts";

const baseline = calculateCostEstimate({
  basis: "Early estimate",
  regionAdjustment: "UK average",
  items: [
    {
      category: "Access works",
      description: "Accessible entrance and circulation allowance",
      low: 10_000,
      high: 15_000,
    },
    {
      category: "Main construction",
      description: "Core building work",
      low: 40_000,
      high: 60_000,
    },
  ],
  contingencyPercent: 10,
  vatRate: 20,
  assumptions: ["Subject to design"],
});

test("recalculates a preview without changing the baseline estimate", () => {
  const scenario = parseCostChallengeScenario(
    {
      summary: "Conditional reduced-access comparison.",
      adjustments: [
        {
          category: "Access works",
          low: 5_000,
          high: 8_000,
          rationale: "Preview only, subject to regulatory confirmation.",
        },
      ],
      warnings: ["Confirm accessibility requirements before changing scope."],
      assumptions: ["No approved requirement mandates the omitted work."],
    },
    baseline,
  );

  assert.ok(scenario);
  assert.equal(baseline.items[0].low, 10_000);
  assert.equal(scenario.adjustments[0].currentLow, 10_000);
  assert.equal(scenario.adjustments[0].scenarioLow, 5_000);
  assert.ok(scenario.scenarioEstimate.totalLow < baseline.totalLow);
});

test("rejects adjustments that do not match a baseline category", () => {
  assert.equal(
    parseCostChallengeScenario(
      {
        summary: "Unsupported comparison.",
        adjustments: [
          {
            category: "Invented work",
            low: 1,
            high: 2,
            rationale: "Not present in the baseline.",
          },
        ],
        warnings: [],
        assumptions: [],
      },
      baseline,
    ),
    null,
  );
});
