"use client";

import {
  fixtureFields,
  maximumProjectSpaces,
  parseFloorAreaM2,
  parseProjectSpaces,
  spaceMetrics,
  totalFloorAreaM2,
  type FixtureKey,
  type ProjectSpace,
} from "@/lib/project-spaces";

export type SpaceDraft = {
  id: string;
  name: string;
  lengthM: string;
  widthM: string;
  heightM: string;
  fixtures: Record<FixtureKey, string>;
};

function emptyFixtureDrafts() {
  return Object.fromEntries(
    fixtureFields.map(({ key }) => [key, ""]),
  ) as Record<FixtureKey, string>;
}

export function newSpaceDraft(
  name = "",
  id: string = crypto.randomUUID(),
): SpaceDraft {
  return {
    id,
    name,
    lengthM: "",
    widthM: "",
    heightM: "",
    fixtures: emptyFixtureDrafts(),
  };
}

export function spacesToDrafts(spaces: ProjectSpace[]): SpaceDraft[] {
  return spaces.map((space) => ({
    id: crypto.randomUUID(),
    name: space.name,
    lengthM: String(space.lengthM),
    widthM: String(space.widthM),
    heightM: String(space.heightM),
    fixtures: Object.fromEntries(
      fixtureFields.map(({ key }) => [
        key,
        space.fixtures[key] ? String(space.fixtures[key]) : "",
      ]),
    ) as Record<FixtureKey, string>,
  }));
}

function draftToCandidate(draft: SpaceDraft) {
  return {
    name: draft.name,
    lengthM: Number(draft.lengthM),
    widthM: Number(draft.widthM),
    heightM: Number(draft.heightM),
    fixtures: Object.fromEntries(
      fixtureFields.map(({ key }) => [
        key,
        draft.fixtures[key].trim() ? Number(draft.fixtures[key]) : 0,
      ]),
    ),
  };
}

export function draftsToSpaces(
  drafts: SpaceDraft[],
): { spaces: ProjectSpace[]; error: string } {
  for (const [index, draft] of drafts.entries()) {
    const label = draft.name.trim() || `Space ${index + 1}`;
    if (!draft.name.trim()) {
      return { spaces: [], error: `Give space ${index + 1} a name.` };
    }
    if (!parseProjectSpaces([draftToCandidate(draft)])) {
      return {
        spaces: [],
        error: `Check ${label}: length and width must be between 0.01 and 100 m, height between 0.01 and 20 m, and fixture counts whole numbers from 0 to 200.`,
      };
    }
  }
  return {
    spaces: parseProjectSpaces(drafts.map(draftToCandidate)) ?? [],
    error: "",
  };
}

function previewMetrics(draft: SpaceDraft) {
  const parsed = parseProjectSpaces([
    { ...draftToCandidate(draft), name: "preview", fixtures: {} },
  ]);
  return parsed?.[0] ? spaceMetrics(parsed[0]) : null;
}

function formatNumber(value: number) {
  return value.toLocaleString("en-GB", { maximumFractionDigits: 2 });
}

const inputClass =
  "mt-1 min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-normal text-slate-900 shadow-sm outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100";

export default function ProjectSpacesEditor({
  value,
  onChange,
  manualFloorArea,
  onManualFloorAreaChange,
}: {
  value: SpaceDraft[];
  onChange: (drafts: SpaceDraft[]) => void;
  manualFloorArea: string;
  onManualFloorAreaChange: (value: string) => void;
}) {
  const update = (id: string, change: Partial<SpaceDraft>) =>
    onChange(
      value.map((draft) => (draft.id === id ? { ...draft, ...change } : draft)),
    );
  const validTotals = value
    .map(previewMetrics)
    .filter((metrics) => metrics !== null);
  const total = totalFloorAreaM2(
    parseProjectSpaces(
      value
        .filter((draft) => previewMetrics(draft))
        .map((draft) => ({ ...draftToCandidate(draft), name: "x", fixtures: {} })),
    ) ?? [],
  );

  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-blue-50 p-4 text-sm leading-6 text-blue-950">
        <p className="font-semibold">How to measure</p>
        <ul className="mt-1 list-disc space-y-1 pl-5">
          <li>
            Add each room or area the work covers, for example
            &ldquo;Garage&rdquo;, &ldquo;Kitchen&rdquo; or &ldquo;Rear
            extension&rdquo;.
          </li>
          <li>
            Measure <strong>length</strong> and <strong>width</strong> wall to
            wall at floor level, and <strong>height</strong> from floor to
            ceiling, in metres (for example 4.25).
          </li>
          <li>
            For L-shaped spaces, add each rectangle as a separate space.
          </li>
          <li>
            Count the fixtures you want in the finished space, not what is
            there now. Leave a count blank if none are needed.
          </li>
        </ul>
      </div>

      {value.map((draft, index) => {
        const metrics = previewMetrics(draft);
        return (
          <fieldset
            key={draft.id}
            className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
          >
            <div className="flex items-start justify-between gap-3">
              <legend className="text-sm font-semibold text-slate-950">
                Space {index + 1}
              </legend>
              <button
                type="button"
                onClick={() =>
                  onChange(value.filter((item) => item.id !== draft.id))
                }
                className="text-sm font-semibold text-red-700 hover:text-red-900"
              >
                Remove
              </button>
            </div>
            <label className="mt-3 block text-sm font-medium text-slate-800">
              Space name
              <input
                type="text"
                maxLength={80}
                value={draft.name}
                onChange={(event) =>
                  update(draft.id, { name: event.target.value })
                }
                placeholder="For example: Garage"
                className={inputClass}
              />
            </label>
            <div className="mt-3 grid grid-cols-3 gap-3">
              {(
                [
                  ["lengthM", "Length (m)", 100],
                  ["widthM", "Width (m)", 100],
                  ["heightM", "Height (m)", 20],
                ] as const
              ).map(([key, label, maximum]) => (
                <label
                  key={key}
                  className="block text-sm font-medium text-slate-800"
                >
                  {label}
                  <input
                    type="number"
                    inputMode="decimal"
                    min="0.01"
                    max={maximum}
                    step="0.01"
                    value={draft[key]}
                    onChange={(event) =>
                      update(draft.id, { [key]: event.target.value })
                    }
                    className={inputClass}
                  />
                </label>
              ))}
            </div>
            <p className="mt-3 rounded-xl bg-slate-50 px-3 py-2 text-xs leading-5 text-slate-600">
              {metrics
                ? `Floor ${formatNumber(metrics.floorAreaM2)} m² • Walls ${formatNumber(metrics.wallAreaM2)} m² (before windows and doors) • Volume ${formatNumber(metrics.volumeM3)} m³`
                : "Enter length, width and height to calculate the areas."}
            </p>
            <details className="mt-3 rounded-xl border border-slate-200 p-3" open>
              <summary className="cursor-pointer text-sm font-semibold text-slate-900">
                Fixtures and fittings in this space
              </summary>
              <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
                {fixtureFields.map(({ key, label }) => (
                  <label
                    key={key}
                    className="block text-xs font-medium text-slate-700"
                  >
                    {label}
                    <input
                      type="number"
                      inputMode="numeric"
                      min="0"
                      max="200"
                      step="1"
                      value={draft.fixtures[key]}
                      onChange={(event) =>
                        update(draft.id, {
                          fixtures: {
                            ...draft.fixtures,
                            [key]: event.target.value,
                          },
                        })
                      }
                      placeholder="0"
                      className={inputClass}
                    />
                  </label>
                ))}
              </div>
            </details>
          </fieldset>
        );
      })}

      {value.length < maximumProjectSpaces ? (
        <button
          type="button"
          onClick={() => onChange([...value, newSpaceDraft()])}
          className="inline-flex min-h-11 items-center justify-center rounded-full border border-blue-300 bg-white px-5 text-sm font-semibold text-blue-700 transition hover:bg-blue-50"
        >
          + Add {value.length === 0 ? "a" : "another"} space
        </button>
      ) : null}

      <p className="text-sm font-semibold text-slate-900">
        Calculated floor area:{" "}
        {total !== null
          ? `${formatNumber(total)} m² across ${validTotals.length} ${
              validTotals.length === 1 ? "space" : "spaces"
            }`
          : "not yet calculated"}
      </p>
      <label className="block rounded-2xl border border-slate-200 bg-slate-50 p-4 text-sm font-medium text-slate-800">
        Total project floor area (m²) — optional manual entry
        <input
          type="number"
          inputMode="decimal"
          min="0.1"
          max="100000"
          step="0.1"
          value={manualFloorArea}
          onChange={(event) => onManualFloorAreaChange(event.target.value)}
          placeholder={
            total !== null ? `Leave blank to use ${formatNumber(total)}` : "For example 18.5"
          }
          className={inputClass}
        />
        <span className="mt-2 block text-xs font-normal leading-5 text-slate-500">
          Leave blank to use the calculated total. Enter a figure if you already
          know the overall floor area, for example from drawings. It will be used
          for the report&rsquo;s total floor area and cost per m².
        </span>
      </label>
    </div>
  );
}

export function parseManualFloorAreaDraft(
  draft: string,
): { value: number | null; error: string } {
  if (!draft.trim()) {
    return { value: null, error: "" };
  }
  const value = parseFloorAreaM2(Number(draft));
  return typeof value === "number"
    ? { value, error: "" }
    : {
        value: null,
        error:
          "Total project floor area must be a number greater than 0 and no more than 100,000 m², or left blank.",
      };
}
