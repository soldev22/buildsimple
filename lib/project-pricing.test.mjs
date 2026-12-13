import assert from "node:assert/strict";
import test from "node:test";
import {
  roundLabourDays,
  validatePricingPhotoMeasurements,
} from "./project-pricing.ts";

test("requires a calibrated reference for every pricing image", () => {
  assert.equal(
    validatePricingPhotoMeasurements(
      [
        {
          originalName: "front.jpg",
          hasReference: true,
          referenceMm: 900,
          measurementCount: 2,
        },
      ],
      ["front.jpg"],
    ),
    null,
  );
  assert.match(
    validatePricingPhotoMeasurements(
      [
        {
          originalName: "front.jpg",
          hasReference: false,
          referenceMm: null,
          measurementCount: 0,
        },
      ],
      ["front.jpg"],
    ),
    /known reference dimension/,
  );
});

test("rejects missing or reordered image measurement evidence", () => {
  const evidence = [
    {
      originalName: "inside.jpg",
      hasReference: true,
      referenceMm: 900,
      measurementCount: 0,
    },
  ];
  assert.match(
    validatePricingPhotoMeasurements(evidence, ["front.jpg", "inside.jpg"]),
    /every project image/,
  );
  assert.match(
    validatePricingPhotoMeasurements(evidence, ["front.jpg"]),
    /front\.jpg/,
  );
});

test("requires at least one measured item as well as a calibrated reference", () => {
  assert.match(
    validatePricingPhotoMeasurements(
      [
        {
          originalName: "room.jpg",
          hasReference: true,
          referenceMm: 900,
          measurementCount: 0,
        },
      ],
      ["room.jpg"],
    ),
    /at least one measurement/,
  );
});

test("rounds labour durations up to the next tenth of a day", () => {
  assert.equal(roundLabourDays(0.01), 0.1);
  assert.equal(roundLabourDays(1.21), 1.3);
  assert.equal(roundLabourDays(2), 2);
});
