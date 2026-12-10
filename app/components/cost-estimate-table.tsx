import {
  calculateEconomyTargetEstimate,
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
  const target = calculateEconomyTargetEstimate(estimate);

  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
      <div className="border-b border-slate-200 bg-slate-50 p-4 sm:p-5">
        <p className="text-xs font-bold uppercase tracking-[0.16em] text-blue-700">
          Early cost estimate
        </p>
        <h4 className="mt-2 text-lg font-bold text-slate-950">
          Economy target estimate
        </h4>
        <p className="mt-2 text-sm leading-6 text-slate-600">
          {estimate.basis}
        </p>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[36rem] text-left text-sm">
          <thead className="bg-slate-100 text-xs uppercase tracking-wide text-slate-600">
            <tr>
              <th className="px-4 py-3 font-semibold">Work package</th>
              <th className="px-4 py-3 font-semibold">Included scope</th>
              <th className="px-4 py-3 text-right font-semibold">
                Target cost
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {target.items.map((item) => (
              <tr key={`${item.category}-${item.description}`}>
                <td className="px-4 py-3 font-semibold text-slate-900">
                  {item.category}
                </td>
                <td className="px-4 py-3 leading-6 text-slate-600">
                  {item.description}
                </td>
                <td className="whitespace-nowrap px-4 py-3 text-right font-semibold text-slate-700">
                  {pounds(item.target)}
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
                {pounds(target.subtotal)}
              </td>
            </tr>
            <tr>
              <th colSpan={2} className="px-4 py-3 font-medium text-slate-700">
                Contingency ({estimate.contingencyPercent}%)
              </th>
              <td className="px-4 py-3 text-right text-slate-700">
                {pounds(target.contingency)}
              </td>
            </tr>
            <tr>
              <th colSpan={2} className="px-4 py-3 font-medium text-slate-700">
                VAT ({estimate.vatRate}%)
              </th>
              <td className="px-4 py-3 text-right text-slate-700">
                {pounds(target.vat)}
              </td>
            </tr>
            <tr className="bg-blue-700 text-white">
              <th colSpan={2} className="px-4 py-4 text-base font-bold">
                Estimated total
              </th>
              <td className="px-4 py-4 text-right text-base font-bold">
                {pounds(target.total)}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>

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
          The target uses 75% of the midpoint of the initial planning range.
        </p>
      </div>
    </section>
  );
}
