export const fixtureFields = [
  { key: "doubleSockets", label: "Double sockets" },
  { key: "lightFittings", label: "Light fittings" },
  { key: "lightSwitches", label: "Light switches" },
  { key: "radiators", label: "Radiators" },
  { key: "windows", label: "Windows" },
  { key: "externalDoors", label: "External doors" },
  { key: "internalDoors", label: "Internal doors" },
  { key: "extractorFans", label: "Extractor fans" },
  { key: "smokeAlarms", label: "Smoke/heat alarms" },
  { key: "dataPoints", label: "Data/TV points" },
  { key: "sinks", label: "Sinks/basins" },
  { key: "toilets", label: "Toilets" },
  { key: "showersOrBaths", label: "Showers/baths" },
] as const;

export type FixtureKey = (typeof fixtureFields)[number]["key"];

export type SpaceFixtures = Record<FixtureKey, number>;

export type ProjectSpace = {
  name: string;
  lengthM: number;
  widthM: number;
  heightM: number;
  fixtures: SpaceFixtures;
};

export const maximumProjectSpaces = 20;
const maximumLengthM = 100;
const maximumHeightM = 20;
const maximumFixtureCount = 200;

export function emptyFixtures(): SpaceFixtures {
  return Object.fromEntries(
    fixtureFields.map(({ key }) => [key, 0]),
  ) as SpaceFixtures;
}

function dimension(value: unknown, maximum: number) {
  return typeof value === "number" &&
    Number.isFinite(value) &&
    value > 0 &&
    value <= maximum
    ? value
    : null;
}

export function parseProjectSpaces(value: unknown): ProjectSpace[] | null {
  if (value === null || typeof value === "undefined") {
    return [];
  }
  if (!Array.isArray(value) || value.length > maximumProjectSpaces) {
    return null;
  }
  const spaces: ProjectSpace[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") {
      return null;
    }
    const candidate = item as Record<string, unknown>;
    const name =
      typeof candidate.name === "string" ? candidate.name.trim() : "";
    const lengthM = dimension(candidate.lengthM, maximumLengthM);
    const widthM = dimension(candidate.widthM, maximumLengthM);
    const heightM = dimension(candidate.heightM, maximumHeightM);
    if (!name || name.length > 80 || !lengthM || !widthM || !heightM) {
      return null;
    }
    const rawFixtures =
      candidate.fixtures && typeof candidate.fixtures === "object"
        ? (candidate.fixtures as Record<string, unknown>)
        : {};
    const fixtures = emptyFixtures();
    for (const { key } of fixtureFields) {
      const count = rawFixtures[key];
      if (typeof count === "undefined" || count === null) {
        continue;
      }
      if (
        typeof count !== "number" ||
        !Number.isInteger(count) ||
        count < 0 ||
        count > maximumFixtureCount
      ) {
        return null;
      }
      fixtures[key] = count;
    }
    spaces.push({ name, lengthM, widthM, heightM, fixtures });
  }
  return spaces;
}

function round(value: number, places = 2) {
  const factor = 10 ** places;
  return Math.round(value * factor) / factor;
}

export function spaceMetrics(space: ProjectSpace) {
  return {
    floorAreaM2: round(space.lengthM * space.widthM),
    // Gross wall area before deducting windows and doors.
    wallAreaM2: round(2 * (space.lengthM + space.widthM) * space.heightM),
    volumeM3: round(space.lengthM * space.widthM * space.heightM),
  };
}

export function totalFloorAreaM2(spaces: ProjectSpace[]) {
  if (spaces.length === 0) {
    return null;
  }
  return round(
    spaces.reduce((total, space) => total + space.lengthM * space.widthM, 0),
  );
}

export const maximumFloorAreaM2 = 100_000;

// Returns null when absent and undefined when the supplied value is invalid.
export function parseFloorAreaM2(value: unknown): number | null | undefined {
  if (value === null || typeof value === "undefined") {
    return null;
  }
  return typeof value === "number" &&
    Number.isFinite(value) &&
    value > 0 &&
    value <= maximumFloorAreaM2
    ? value
    : undefined;
}

// A client-entered total takes precedence over the area calculated from spaces.
export function resolveProjectFloorAreaM2(
  manualFloorAreaM2: number | null,
  spaces: ProjectSpace[],
) {
  return manualFloorAreaM2 ?? totalFloorAreaM2(spaces);
}

export function fixtureSummary(fixtures: SpaceFixtures) {
  return fixtureFields
    .filter(({ key }) => fixtures[key] > 0)
    .map(({ key, label }) => `${label}: ${fixtures[key]}`);
}

export function describeProjectSpaces(spaces: ProjectSpace[]) {
  return spaces.map((space) => ({
    name: space.name,
    lengthM: space.lengthM,
    widthM: space.widthM,
    heightM: space.heightM,
    ...spaceMetrics(space),
    fixtures: fixtureSummary(space.fixtures),
  }));
}
