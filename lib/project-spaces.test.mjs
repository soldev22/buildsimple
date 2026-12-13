import assert from "node:assert/strict";
import test from "node:test";
import {
  describeProjectSpaces,
  parseProjectSpaces,
  spaceMetrics,
  totalFloorAreaM2,
} from "./project-spaces.ts";

test("parses spaces, defaulting missing fixture counts to zero", () => {
  const spaces = parseProjectSpaces([
    {
      name: " Garage ",
      lengthM: 5.2,
      widthM: 2.8,
      heightM: 2.4,
      fixtures: { doubleSockets: 4, lightFittings: 2 },
    },
  ]);
  assert.equal(spaces?.[0].name, "Garage");
  assert.equal(spaces?.[0].fixtures.doubleSockets, 4);
  assert.equal(spaces?.[0].fixtures.radiators, 0);
});

test("treats missing spaces as an empty list for legacy projects", () => {
  assert.deepEqual(parseProjectSpaces(undefined), []);
  assert.deepEqual(parseProjectSpaces(null), []);
});

test("rejects invalid dimensions and fixture counts", () => {
  const base = { name: "Room", lengthM: 4, widthM: 3, heightM: 2.4 };
  assert.equal(parseProjectSpaces([{ ...base, lengthM: 0 }]), null);
  assert.equal(parseProjectSpaces([{ ...base, heightM: 25 }]), null);
  assert.equal(parseProjectSpaces([{ ...base, name: "  " }]), null);
  assert.equal(
    parseProjectSpaces([{ ...base, fixtures: { doubleSockets: 1.5 } }]),
    null,
  );
  assert.equal(
    parseProjectSpaces([{ ...base, fixtures: { lightFittings: -1 } }]),
    null,
  );
});

test("calculates floor, gross wall area, volume, and total floor area", () => {
  const spaces = parseProjectSpaces([
    { name: "Garage", lengthM: 5, widthM: 3, heightM: 2.4 },
    { name: "Utility", lengthM: 2, widthM: 1.5, heightM: 2.4 },
  ]);
  assert.deepEqual(spaceMetrics(spaces[0]), {
    floorAreaM2: 15,
    wallAreaM2: 38.4,
    volumeM3: 36,
  });
  assert.equal(totalFloorAreaM2(spaces), 18);
  assert.equal(totalFloorAreaM2([]), null);
});

test("describes only fixtures that are present", () => {
  const spaces = parseProjectSpaces([
    {
      name: "Garage",
      lengthM: 5,
      widthM: 3,
      heightM: 2.4,
      fixtures: { doubleSockets: 3, windows: 1 },
    },
  ]);
  assert.deepEqual(describeProjectSpaces(spaces)[0].fixtures, [
    "Double sockets: 3",
    "Windows: 1",
  ]);
});
