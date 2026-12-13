import {
  calculateMidpointEstimate,
  type CostEstimate,
} from "@/lib/cost-estimate";

type CostEstimateTableProps = {
  estimate: CostEstimate;
};

function pounds(value: number) {
  return new Intl.NumberFormat("en-GB", {
    style: "currency",
    currency: "GBP",
    maximumFractionDigits: 0,
  }).format(value);
}

export default function CostEstimateTable({
  estimate,
}: CostEstimateTableProps) {
  const midpoint = calculateMidpointEstimate(estimate);

  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
      <div className="border-b border-slate-200 bg-slate-50 p-4 sm:p-5">
        <p className="text-xs font-bold uppercase tracking-[0.16em] text-blue-700">
          Early cost estimate
        </p>
        <h4 className="mt-2 text-lg font-bold text-slate-950">
          Initial project estimate
        </h4>
        <p className="mt-2 text-sm leading-6 text-slate-600">
          {estimate.basis}
        </p>
        <p className="mt-3 rounded-xl bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-900">
          {estimate.pricingMode === "public-reference"
            ? "Generic public-reference guidance because the available evidence was not sufficient for a project-specific price."
            : "Project-specific planning estimate based on the supplied answers, images, and calibrated measurements."}{" "}
          Confidence: {estimate.pricingConfidence ?? "medium"}.
        </p>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[36rem] text-left text-sm">
          <thead className="bg-slate-100 text-xs uppercase tracking-wide text-slate-600">
            <tr>
              <th className="px-4 py-3 font-semibold">Work package</th>
              <th className="px-4 py-3 font-semibold">Included scope</th>
              <th className="px-4 py-3 text-right font-semibold">
                Estimated cost
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {midpoint.items.map((item) => (
              <tr key={`${item.category}-${item.description}`}>
                <td className="px-4 py-3 font-semibold text-slate-900">
                  {item.category}
                </td>
                <td className="px-4 py-3 leading-6 text-slate-600">
                  {item.description}
                </td>
                <td className="whitespace-nowrap px-4 py-3 text-right font-semibold text-slate-700">
                  {pounds(item.amount)}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot className="border-t-2 border-slate-300 bg-slate-50">
            <tr>
              <th colSpan={2} className="px-4 py-3 font-semibold text-slate-900">
                Work package subtotal
              </th>
              <td className="px-4 py-3 text-right font-semibold">
                {pounds(midpoint.subtotal)}
              </td>
            </tr>
            <tr>
              <th colSpan={2} className="px-4 py-3 font-medium text-slate-700">
                Contingency ({estimate.contingencyPercent}%)
              </th>
              <td className="px-4 py-3 text-right text-slate-700">
                {pounds(midpoint.contingency)}
              </td>
            </tr>
            <tr>
              <th colSpan={2} className="px-4 py-3 font-medium text-slate-700">
                VAT ({estimate.vatRate}%)
              </th>
              <td className="px-4 py-3 text-right text-slate-700">
                {pounds(midpoint.vat)}
              </td>
            </tr>
            <tr className="bg-blue-700 text-white">
              <th colSpan={2} className="px-4 py-4 text-base font-bold">
                Estimated total
              </th>
              <td className="px-4 py-4 text-right text-base font-bold">
                {pounds(midpoint.total)}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>

      <div className="grid border-t border-slate-200 sm:grid-cols-3">
        <div className="p-4 sm:p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Labour midpoint
          </p>
          <p className="mt-1 text-xl font-bold text-slate-950">
            {pounds(midpoint.labour)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {midpoint.labourDays.toFixed(1)} labour days
          </p>
        </div>
        <div className="border-t border-slate-200 p-4 sm:border-l sm:border-t-0 sm:p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Materials midpoint
          </p>
          <p className="mt-1 text-xl font-bold text-slate-950">
            {pounds(midpoint.materials)}
          </p>
        </div>
        <div className="border-t border-slate-200 p-4 sm:border-l sm:border-t-0 sm:p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Other project costs
          </p>
          <p className="mt-1 text-xl font-bold text-slate-950">
            {pounds(midpoint.other)}
          </p>
        </div>
      </div>

      {estimate.tasks.length > 0 ? (
        <div className="border-t border-slate-200 p-4 sm:p-5">
          <h5 className="text-sm font-semibold text-slate-900">
            Detailed task plan
          </h5>
          <ol className="mt-3 space-y-2">
            {estimate.tasks.map((task, index) => (
              <li
                key={`${index}-${task.description}`}
                className="flex gap-3 rounded-xl bg-slate-50 px-3 py-2 text-sm text-slate-700"
              >
                <span className="font-bold text-blue-700">{index + 1}.</span>
                <span className="flex-1">{task.description}</span>
                <span className="whitespace-nowrap font-semibold text-slate-900">
                  {task.labourDays.toFixed(1)} day
                  {task.labourDays === 1 ? "" : "s"}
                </span>
              </li>
            ))}
          </ol>
        </div>
      ) : null}

      {estimate.materials.length > 0 ? (
        <div className="border-t border-slate-200 p-4 sm:p-5">
          <h5 className="text-sm font-semibold text-slate-900">
            Material schedule
          </h5>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[30rem] text-left text-sm">
              <thead className="text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="pb-2 font-semibold">Material</th>
                  <th className="pb-2 text-right font-semibold">Calculated</th>
                  <th className="pb-2 text-right font-semibold">Order quantity</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {estimate.materials.map((material) => (
                  <tr key={`${material.name}-${material.unit}`}>
                    <td className="py-2 text-slate-800">{material.name}</td>
                    <td className="py-2 text-right text-slate-600">
                      {material.quantity.toLocaleString("en-GB")} {material.unit}
                    </td>
                    <td className="py-2 text-right font-semibold text-slate-900">
                      {material.orderQuantity.toLocaleString("en-GB")}{" "}
                      {material.unit}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {estimate.pricingSources.length > 0 ? (
        <div className="border-t border-slate-200 p-4 sm:p-5">
          <h5 className="text-sm font-semibold text-slate-900">
            Verified pricing sources
          </h5>
          <ul className="mt-2 space-y-2 text-xs leading-5 text-slate-600">
            {estimate.pricingSources.map((source) => (
              <li key={source.recordId}>
                <strong className="text-slate-800">{source.sourceName}</strong>
                {" — "}
                {source.sourceReference}, effective{" "}
                {new Intl.DateTimeFormat("en-GB").format(
                  new Date(`${source.effectiveFrom}T00:00:00`),
                )}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="border-t border-slate-200 p-4 sm:p-5">
        <h5 className="text-sm font-semibold text-slate-900">Assumptions</h5>
        <ul className="mt-2 space-y-1 text-xs leading-5 text-slate-600">
          {estimate.assumptions.map((assumption) => (
            <li key={assumption}>• {assumption}</li>
          ))}
        </ul>
        <p className="mt-3 text-xs leading-5 text-amber-800">
          This is early planning guidance, not a quotation. A measured survey,
          developed design, specification, and contractor pricing are required
          before committing to a budget.
        </p>
        <p className="mt-2 text-xs leading-5 text-slate-500">
          Each displayed work-package amount is the midpoint of its initial
          planning range.
        </p>
      </div>
    </section>
  );
}
