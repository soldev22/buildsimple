export type CostEstimateItem = {
  category: string;
  description: string;
  low: number;
  high: number;
  costType: "labour" | "materials" | "other";
};

export type CostEstimateTask = {
  description: string;
  labourDays: number;
};

export type CostEstimateMaterial = {
  name: string;
  quantity: number;
  unit: string;
  orderQuantity: number;
};

export type CostEstimateSource = {
  recordId: string;
  sourceName: string;
  sourceReference: string;
  effectiveFrom: string;
};

export type CostEstimateInput = {
  basis: string;
  regionAdjustment: string;
  items: CostEstimateItem[];
  contingencyPercent: number;
  vatRate: number;
  assumptions: string[];
  pricingMode?: "project-specific" | "public-reference";
  pricingConfidence?: "low" | "medium" | "high";
  tasks?: CostEstimateTask[];
  materials?: CostEstimateMaterial[];
  pricingSourceRecordIds?: string[];
  pricingSources?: CostEstimateSource[];
};

export type CostEstimate = CostEstimateInput & {
  tasks: CostEstimateTask[];
  materials: CostEstimateMaterial[];
  pricingSourceRecordIds: string[];
  pricingSources: CostEstimateSource[];
  subtotalLow: number;
  subtotalHigh: number;
  contingencyLow: number;
  contingencyHigh: number;
  vatLow: number;
  vatHigh: number;
  totalLow: number;
  totalHigh: number;
};

export type MidpointEstimate = {
  items: (CostEstimateItem & { amount: number })[];
  subtotal: number;
  contingency: number;
  vat: number;
  total: number;
  labour: number;
  materials: number;
  other: number;
  labourDays: number;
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
    tasks: input.tasks ?? [],
    materials: input.materials ?? [],
    pricingSourceRecordIds: input.pricingSourceRecordIds ?? [],
    pricingSources: input.pricingSources ?? [],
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

export function calculateMidpointEstimate(
  estimate: CostEstimate,
): MidpointEstimate {
  const items = estimate.items.map((item) => ({
    ...item,
    amount: rounded((item.low + item.high) / 2),
  }));
  const subtotal = items.reduce((total, item) => total + item.amount, 0);
  const labour = items
    .filter((item) => item.costType === "labour")
    .reduce((total, item) => total + item.amount, 0);
  const materials = items
    .filter((item) => item.costType === "materials")
    .reduce((total, item) => total + item.amount, 0);
  const other = subtotal - labour - materials;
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
    labour,
    materials,
    other,
    labourDays: estimate.tasks.reduce(
      (total, task) => total + task.labourDays,
      0,
    ),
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
    ) ||
    (candidate.tasks !== undefined &&
      (!Array.isArray(candidate.tasks) ||
        candidate.tasks.length > 50)) ||
    (candidate.materials !== undefined &&
      (!Array.isArray(candidate.materials) ||
        candidate.materials.length > 100)) ||
    (candidate.pricingSourceRecordIds !== undefined &&
      (!Array.isArray(candidate.pricingSourceRecordIds) ||
        candidate.pricingSourceRecordIds.length > 20 ||
        !candidate.pricingSourceRecordIds.every(
          (id) =>
            typeof id === "string" &&
            /^[a-z0-9][a-z0-9-]{2,79}$/.test(id),
        ))) ||
    (candidate.pricingSources !== undefined &&
      (!Array.isArray(candidate.pricingSources) ||
        candidate.pricingSources.length > 20)) ||
    (candidate.pricingMode !== undefined &&
      candidate.pricingMode !== "project-specific" &&
      candidate.pricingMode !== "public-reference") ||
    (candidate.pricingConfidence !== undefined &&
      candidate.pricingConfidence !== "low" &&
      candidate.pricingConfidence !== "medium" &&
      candidate.pricingConfidence !== "high")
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
      item.high > 50_000_000 ||
      (item.costType !== undefined &&
        item.costType !== "labour" &&
        item.costType !== "materials" &&
        item.costType !== "other")
    ) {
      return null;
    }
    items.push({
      category: item.category.trim(),
      description: item.description.trim(),
      low: Math.round(item.low),
      high: Math.round(item.high),
      costType:
        item.costType === "labour" || item.costType === "materials"
          ? item.costType
          : "other",
    });
  }

  const tasks: CostEstimateTask[] = [];
  for (const value of Array.isArray(candidate.tasks) ? candidate.tasks : []) {
    if (!value || typeof value !== "object") {
      return null;
    }
    const task = value as Record<string, unknown>;
    if (
      typeof task.description !== "string" ||
      !task.description.trim() ||
      task.description.length > 1_000 ||
      typeof task.labourDays !== "number" ||
      !Number.isFinite(task.labourDays) ||
      task.labourDays < 0.1 ||
      task.labourDays > 365 ||
      Math.abs(task.labourDays * 10 - Math.round(task.labourDays * 10)) >
        0.000001
    ) {
      return null;
    }
    tasks.push({
      description: task.description.trim(),
      labourDays: task.labourDays,
    });
  }

  const materials: CostEstimateMaterial[] = [];
  for (const value of Array.isArray(candidate.materials)
    ? candidate.materials
    : []) {
    if (!value || typeof value !== "object") {
      return null;
    }
    const material = value as Record<string, unknown>;
    if (
      typeof material.name !== "string" ||
      !material.name.trim() ||
      material.name.length > 200 ||
      typeof material.unit !== "string" ||
      !material.unit.trim() ||
      material.unit.length > 40 ||
      typeof material.quantity !== "number" ||
      !Number.isFinite(material.quantity) ||
      material.quantity <= 0 ||
      material.quantity > 10_000_000 ||
      typeof material.orderQuantity !== "number" ||
      !Number.isFinite(material.orderQuantity) ||
      material.orderQuantity <= 0 ||
      material.orderQuantity > 10_000_000
    ) {
      return null;
    }
    materials.push({
      name: material.name.trim(),
      unit: material.unit.trim(),
      quantity: Math.round(material.quantity * 100) / 100,
      orderQuantity: Math.ceil(material.orderQuantity),
    });
  }

  const pricingSources: CostEstimateSource[] = [];
  for (const value of Array.isArray(candidate.pricingSources)
    ? candidate.pricingSources
    : []) {
    if (!value || typeof value !== "object") {
      return null;
    }
    const source = value as Record<string, unknown>;
    if (
      typeof source.recordId !== "string" ||
      !/^[a-z0-9][a-z0-9-]{2,79}$/.test(source.recordId) ||
      typeof source.sourceName !== "string" ||
      !source.sourceName.trim() ||
      source.sourceName.length > 200 ||
      typeof source.sourceReference !== "string" ||
      !source.sourceReference.trim() ||
      source.sourceReference.length > 300 ||
      typeof source.effectiveFrom !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(source.effectiveFrom)
    ) {
      return null;
    }
    pricingSources.push({
      recordId: source.recordId,
      sourceName: source.sourceName.trim(),
      sourceReference: source.sourceReference.trim(),
      effectiveFrom: source.effectiveFrom,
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
    pricingMode:
      candidate.pricingMode === "public-reference"
        ? "public-reference"
        : "project-specific",
    pricingConfidence:
      candidate.pricingConfidence === "low" ||
      candidate.pricingConfidence === "high"
        ? candidate.pricingConfidence
        : "medium",
    tasks,
    materials,
    pricingSourceRecordIds: Array.isArray(candidate.pricingSourceRecordIds)
      ? candidate.pricingSourceRecordIds
      : [],
    pricingSources,
  });
}
