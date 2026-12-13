export type PhotoDimensionLine = {
  id: string;
  start: { x: number; y: number };
  end: { x: number; y: number };
};

export type PhotoMeasurementEvidence = {
  originalName: string;
  hasReference: boolean;
  referenceMm: number | null;
  measurementCount: number;
  annotations?: {
    width: number;
    height: number;
    calibration: PhotoDimensionLine;
    measurements: PhotoDimensionLine[];
  };
};

function parseLine(value: unknown): PhotoDimensionLine | null {
  if (!value || typeof value !== "object") {
    return null;
  }
  const line = value as Record<string, unknown>;
  const start = line.start as Record<string, unknown> | undefined;
  const end = line.end as Record<string, unknown> | undefined;
  if (
    typeof line.id !== "string" ||
    !start ||
    !end ||
    ![start.x, start.y, end.x, end.y].every(
      (coordinate) =>
        typeof coordinate === "number" && Number.isFinite(coordinate),
    )
  ) {
    return null;
  }
  return {
    id: line.id,
    start: { x: start.x as number, y: start.y as number },
    end: { x: end.x as number, y: end.y as number },
  };
}

export function parsePhotoMeasurementEvidence(
  value: unknown,
): PhotoMeasurementEvidence[] | null {
  if (!Array.isArray(value) || value.length > 12) {
    return null;
  }
  const result: PhotoMeasurementEvidence[] = [];
  for (const rawItem of value) {
    if (!rawItem || typeof rawItem !== "object") {
      return null;
    }
    const item = rawItem as Record<string, unknown>;
    if (
      typeof item.originalName !== "string" ||
      typeof item.hasReference !== "boolean" ||
      (typeof item.referenceMm !== "number" && item.referenceMm !== null) ||
      typeof item.measurementCount !== "number" ||
      !Number.isInteger(item.measurementCount)
    ) {
      return null;
    }
    let annotations: PhotoMeasurementEvidence["annotations"];
    if (item.annotations !== undefined) {
      if (!item.annotations || typeof item.annotations !== "object") {
        return null;
      }
      const rawAnnotations = item.annotations as Record<string, unknown>;
      const calibration = parseLine(rawAnnotations.calibration);
      if (
        typeof rawAnnotations.width !== "number" ||
        typeof rawAnnotations.height !== "number" ||
        !Number.isFinite(rawAnnotations.width) ||
        !Number.isFinite(rawAnnotations.height) ||
        rawAnnotations.width <= 0 ||
        rawAnnotations.height <= 0 ||
        !calibration ||
        !Array.isArray(rawAnnotations.measurements) ||
        rawAnnotations.measurements.length > 100
      ) {
        return null;
      }
      const measurements = rawAnnotations.measurements.map(parseLine);
      if (measurements.some((line) => line === null)) {
        return null;
      }
      annotations = {
        width: rawAnnotations.width,
        height: rawAnnotations.height,
        calibration,
        measurements: measurements as PhotoDimensionLine[],
      };
    }
    result.push({
      originalName: item.originalName,
      hasReference: item.hasReference,
      referenceMm: item.referenceMm as number | null,
      measurementCount: item.measurementCount,
      annotations,
    });
  }
  return result;
}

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
      item.measurementCount < 1
    ) {
      return `Add a known reference dimension and at least one measurement to "${photoNames[index]}" before requesting prices.`;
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
