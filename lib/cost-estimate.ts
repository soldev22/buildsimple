export type CostEstimateItem = {
  category: string;
  description: string;
  low: number;
  high: number;
};

export type CostEstimateInput = {
  basis: string;
  regionAdjustment: string;
  items: CostEstimateItem[];
  contingencyPercent: number;
  vatRate: number;
  assumptions: string[];
};

export type CostEstimate = CostEstimateInput & {
  subtotalLow: number;
  subtotalHigh: number;
  contingencyLow: number;
  contingencyHigh: number;
  vatLow: number;
  vatHigh: number;
  totalLow: number;
  totalHigh: number;
};

export type EconomyTargetEstimate = {
  items: (CostEstimateItem & { target: number })[];
  subtotal: number;
  contingency: number;
  vat: number;
  total: number;
};

function rounded(value: number) {
  return Math.round(value);
}

export function calculateCostEstimate(
  input: CostEstimateInput,
): CostEstimate {
  const subtotalLow = input.items.reduce((total, item) => total + item.low, 0);
  const subtotalHigh = input.items.reduce(
    (total, item) => total + item.high,
    0,
  );
  const contingencyLow = subtotalLow * (input.contingencyPercent / 100);
  const contingencyHigh = subtotalHigh * (input.contingencyPercent / 100);
  const vatLow =
    (subtotalLow + contingencyLow) * (input.vatRate / 100);
  const vatHigh =
    (subtotalHigh + contingencyHigh) * (input.vatRate / 100);

  return {
    ...input,
    subtotalLow: rounded(subtotalLow),
    subtotalHigh: rounded(subtotalHigh),
    contingencyLow: rounded(contingencyLow),
    contingencyHigh: rounded(contingencyHigh),
    vatLow: rounded(vatLow),
    vatHigh: rounded(vatHigh),
    totalLow: rounded(subtotalLow + contingencyLow + vatLow),
    totalHigh: rounded(subtotalHigh + contingencyHigh + vatHigh),
  };
}

export function calculateEconomyTargetEstimate(
  estimate: CostEstimate,
): EconomyTargetEstimate {
  const items = estimate.items.map((item) => ({
    ...item,
    target: rounded(((item.low + item.high) / 2) * 0.75),
  }));
  const subtotal = items.reduce((total, item) => total + item.target, 0);
  const contingency = rounded(
    subtotal * (estimate.contingencyPercent / 100),
  );
  const vat = rounded(
    (subtotal + contingency) * (estimate.vatRate / 100),
  );
  return {
    items,
    subtotal,
    contingency,
    vat,
    total: subtotal + contingency + vat,
  };
}

export function parseCostEstimate(value: unknown): CostEstimate | null {
  if (!value || typeof value !== "object") {
    return null;
  }
  const candidate = value as Record<string, unknown>;
  if (
    typeof candidate.basis !== "string" ||
    !candidate.basis.trim() ||
    candidate.basis.length > 1_000 ||
    typeof candidate.regionAdjustment !== "string" ||
    !candidate.regionAdjustment.trim() ||
    candidate.regionAdjustment.length > 500 ||
    !Array.isArray(candidate.items) ||
    candidate.items.length < 3 ||
    candidate.items.length > 20 ||
    typeof candidate.contingencyPercent !== "number" ||
    !Number.isFinite(candidate.contingencyPercent) ||
    candidate.contingencyPercent < 0 ||
    candidate.contingencyPercent > 30 ||
    typeof candidate.vatRate !== "number" ||
    !Number.isFinite(candidate.vatRate) ||
    candidate.vatRate < 0 ||
    candidate.vatRate > 20 ||
    !Array.isArray(candidate.assumptions) ||
    candidate.assumptions.length < 1 ||
    candidate.assumptions.length > 12 ||
    !candidate.assumptions.every(
      (item) =>
        typeof item === "string" && item.trim() && item.length <= 1_000,
    )
  ) {
    return null;
  }

  const items: CostEstimateItem[] = [];
  for (const value of candidate.items) {
    if (!value || typeof value !== "object") {
      return null;
    }
    const item = value as Record<string, unknown>;
    if (
      typeof item.category !== "string" ||
      !item.category.trim() ||
      item.category.length > 120 ||
      typeof item.description !== "string" ||
      !item.description.trim() ||
      item.description.length > 500 ||
      typeof item.low !== "number" ||
      !Number.isFinite(item.low) ||
      typeof item.high !== "number" ||
      !Number.isFinite(item.high) ||
      item.low < 0 ||
      item.high < item.low ||
      item.high > 50_000_000
    ) {
      return null;
    }
    items.push({
      category: item.category.trim(),
      description: item.description.trim(),
      low: Math.round(item.low),
      high: Math.round(item.high),
    });
  }

  return calculateCostEstimate({
    basis: candidate.basis.trim(),
    regionAdjustment: candidate.regionAdjustment.trim(),
    items,
    contingencyPercent: candidate.contingencyPercent,
    vatRate: candidate.vatRate,
    assumptions: candidate.assumptions.map((item) =>
      (item as string).trim(),
    ),
  });
}
