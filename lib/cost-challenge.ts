import {
  calculateCostEstimate,
  type CostEstimate,
  type CostEstimateItem,
} from "./cost-estimate.ts";

export type CostChallengeAdjustment = {
  itemIndex: number;
  category: string;
  currentLow: number;
  currentHigh: number;
  scenarioLow: number;
  scenarioHigh: number;
  rationale: string;
};

export type CostChallengeScenario = {
  summary: string;
  adjustments: CostChallengeAdjustment[];
  warnings: string[];
  assumptions: string[];
  scenarioEstimate: CostEstimate;
  differenceLow: number;
  differenceHigh: number;
};

export type CostChallengeMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  createdAt: string;
  scenario?: CostChallengeScenario;
};

function text(value: unknown, maximumLength: number) {
  return typeof value === "string" &&
    value.trim().length > 0 &&
    value.length <= maximumLength
    ? value.trim()
    : null;
}

function textList(value: unknown, maximumItems: number) {
  if (
    !Array.isArray(value) ||
    value.length > maximumItems ||
    !value.every((item) => text(item, 1_000))
  ) {
    return null;
  }
  return value.map((item) => (item as string).trim());
}

function amount(value: unknown) {
  return typeof value === "number" &&
    Number.isFinite(value) &&
    value >= 0 &&
    value <= 100_000_000
    ? Math.round(value)
    : null;
}

function normalizedCategory(value: string) {
  return value.trim().replace(/\s+/g, " ").toLocaleLowerCase("en-GB");
}

export function parseCostChallengeScenario(
  value: unknown,
  baseline: CostEstimate,
): CostChallengeScenario | null {
  if (!value || typeof value !== "object") {
    return null;
  }

  const candidate = value as Record<string, unknown>;
  const summary = text(candidate.summary, 4_000);
  const warnings = textList(candidate.warnings, 10);
  const assumptions = textList(candidate.assumptions, 12);
  if (
    !summary ||
    !warnings ||
    !assumptions ||
    !Array.isArray(candidate.adjustments) ||
    candidate.adjustments.length > baseline.items.length
  ) {
    return null;
  }

  const baselineIndexesByCategory = new Map<string, number[]>();
  baseline.items.forEach((item, index) => {
    const category = normalizedCategory(item.category);
    baselineIndexesByCategory.set(category, [
      ...(baselineIndexesByCategory.get(category) ?? []),
      index,
    ]);
  });
  const replacements = new Map<number, CostEstimateItem>();
  const adjustments: CostChallengeAdjustment[] = [];

  for (const rawAdjustment of candidate.adjustments) {
    if (!rawAdjustment || typeof rawAdjustment !== "object") {
      return null;
    }
    const adjustment = rawAdjustment as Record<string, unknown>;
    const category = text(adjustment.category, 120);
    const rationale = text(adjustment.rationale, 1_000);
    const low = amount(adjustment.low);
    const high = amount(adjustment.high);
    const categoryIndexes = category
      ? baselineIndexesByCategory.get(normalizedCategory(category)) ?? []
      : [];
    const requestedIndex =
      typeof adjustment.itemIndex === "number" &&
      Number.isInteger(adjustment.itemIndex)
        ? adjustment.itemIndex
        : categoryIndexes.length === 1
          ? categoryIndexes[0]
          : null;
    const current =
      requestedIndex !== null ? baseline.items[requestedIndex] : undefined;
    const baselineCategory = current?.category;

    if (
      !category ||
      !rationale ||
      low === null ||
      high === null ||
      low > high ||
      !current ||
      !baselineCategory ||
      !categoryIndexes.includes(requestedIndex as number) ||
      replacements.has(requestedIndex as number)
    ) {
      return null;
    }

    replacements.set(requestedIndex as number, { ...current, low, high });
    adjustments.push({
      itemIndex: requestedIndex as number,
      category: baselineCategory,
      currentLow: current.low,
      currentHigh: current.high,
      scenarioLow: low,
      scenarioHigh: high,
      rationale,
    });
  }

  const scenarioEstimate = calculateCostEstimate({
    basis: `Preview scenario only. ${summary}`,
    regionAdjustment: baseline.regionAdjustment,
    items: baseline.items.map(
      (item, index) => replacements.get(index) ?? item,
    ),
    contingencyPercent: baseline.contingencyPercent,
    vatRate: baseline.vatRate,
    assumptions,
    pricingMode: baseline.pricingMode,
    pricingConfidence: baseline.pricingConfidence,
    tasks: baseline.tasks,
    materials: baseline.materials,
    pricingSourceRecordIds: baseline.pricingSourceRecordIds,
    pricingSources: baseline.pricingSources,
  });

  return {
    summary,
    adjustments,
    warnings,
    assumptions,
    scenarioEstimate,
    differenceLow: scenarioEstimate.totalLow - baseline.totalLow,
    differenceHigh: scenarioEstimate.totalHigh - baseline.totalHigh,
  };
}

export function parseCostChallengeMessages(
  value: unknown,
  baseline: CostEstimate | null,
): CostChallengeMessage[] | null {
  if (!Array.isArray(value) || value.length > 40) {
    return null;
  }

  const messages: CostChallengeMessage[] = [];
  for (const rawMessage of value) {
    if (!rawMessage || typeof rawMessage !== "object") {
      return null;
    }
    const message = rawMessage as Record<string, unknown>;
    const id = text(message.id, 100);
    const content = text(message.content, 4_000);
    const createdAt = text(message.createdAt, 100);
    if (
      !id ||
      !content ||
      !createdAt ||
      Number.isNaN(Date.parse(createdAt)) ||
      (message.role !== "user" && message.role !== "assistant")
    ) {
      return null;
    }

    let scenario: CostChallengeScenario | undefined;
    if (message.role === "assistant" && message.scenario !== undefined) {
      if (!baseline || !message.scenario || typeof message.scenario !== "object") {
        return null;
      }
      const storedScenario = message.scenario as Record<string, unknown>;
      if (!Array.isArray(storedScenario.adjustments)) {
        return null;
      }
      const normalizedAdjustments = storedScenario.adjustments.map((item) => {
        const adjustment =
          item && typeof item === "object"
            ? (item as Record<string, unknown>)
            : {};
        const storedItemIndex =
          typeof adjustment.itemIndex === "number" &&
          Number.isInteger(adjustment.itemIndex)
            ? adjustment.itemIndex
            : baseline.items.findIndex(
                (item) =>
                  typeof adjustment.category === "string" &&
                  normalizedCategory(item.category) ===
                    normalizedCategory(adjustment.category) &&
                  item.low === adjustment.currentLow &&
                  item.high === adjustment.currentHigh,
              );
        return {
          itemIndex: storedItemIndex,
          category: adjustment.category,
          low: adjustment.scenarioLow,
          high: adjustment.scenarioHigh,
          rationale: adjustment.rationale,
        };
      });
      scenario =
        parseCostChallengeScenario(
          {
            summary: storedScenario.summary,
            adjustments: normalizedAdjustments,
            warnings: storedScenario.warnings,
            assumptions: storedScenario.assumptions,
          },
          baseline,
        ) ?? undefined;
      if (!scenario) {
        return null;
      }
    }

    messages.push({
      id,
      role: message.role,
      content,
      createdAt,
      scenario,
    });
  }
  return messages;
}
