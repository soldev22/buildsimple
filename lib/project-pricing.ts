export type PhotoMeasurementEvidence = {
  originalName: string;
  hasReference: boolean;
  referenceMm: number | null;
  measurementCount: number;
};

export type LabourTask = {
  description: string;
  days: number;
  labourCostLow: number;
  labourCostHigh: number;
};

export type MaterialRequirement = {
  name: string;
  quantity: number;
  unit: string;
  roundedOrderQuantity: number;
  materialCostLow: number;
  materialCostHigh: number;
};

export function validatePricingPhotoMeasurements(
  evidence: unknown,
  photoNames: string[],
) {
  if (!Array.isArray(evidence) || evidence.length !== photoNames.length) {
    return "Add a calibrated known dimension to every project image before requesting prices.";
  }
  for (let index = 0; index < photoNames.length; index += 1) {
    const item =
      evidence[index] && typeof evidence[index] === "object"
        ? (evidence[index] as Record<string, unknown>)
        : {};
    if (
      item.originalName !== photoNames[index] ||
      item.hasReference !== true ||
      typeof item.referenceMm !== "number" ||
      !Number.isFinite(item.referenceMm) ||
      item.referenceMm <= 0 ||
      typeof item.measurementCount !== "number" ||
      !Number.isInteger(item.measurementCount) ||
      item.measurementCount < 0
    ) {
      return `Add a known reference dimension to "${photoNames[index]}" before requesting prices.`;
    }
  }
  return null;
}

export function roundLabourDays(value: number) {
  return Math.ceil(value * 10) / 10;
}

export function validatePricingDays(value: unknown) {
  return (
    typeof value === "number" &&
    Number.isFinite(value) &&
    value > 0 &&
    value <= 365 &&
    Math.abs(value * 10 - Math.round(value * 10)) < 0.000001
  );
}
