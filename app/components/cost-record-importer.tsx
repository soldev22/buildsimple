"use client";

import { ChangeEvent, useState } from "react";

type ImportResult = {
  success?: boolean;
  imported?: number;
  verified?: number;
  draft?: number;
  retired?: number;
  error?: string;
  validationErrors?: {
    row: number;
    field: string;
    message: string;
  }[];
};

export default function CostRecordImporter() {
  const [file, setFile] = useState<File | null>(null);
  const [isImporting, setIsImporting] = useState(false);
  const [error, setError] = useState("");
  const [validationErrors, setValidationErrors] = useState<
    NonNullable<ImportResult["validationErrors"]>
  >([]);
  const [summary, setSummary] = useState("");

  function chooseFile(event: ChangeEvent<HTMLInputElement>) {
    setFile(event.target.files?.[0] ?? null);
    setError("");
    setValidationErrors([]);
    setSummary("");
  }

  async function importFile() {
    if (!file) {
      return;
    }
    if (file.size > 1024 * 1024) {
      setError("Choose a CSV file no larger than 1 MB.");
      return;
    }

    setIsImporting(true);
    setError("");
    setValidationErrors([]);
    setSummary("");
    try {
      const response = await fetch("/api/cost-records/import", {
        method: "POST",
        headers: { "Content-Type": "text/csv; charset=utf-8" },
        body: await file.text(),
      });
      const result = (await response.json()) as ImportResult;
      if (!response.ok || !result.success) {
        setValidationErrors(result.validationErrors ?? []);
        throw new Error(result.error ?? "The cost records could not be imported.");
      }
      setSummary(
        `${result.verified ?? 0} verified, ${result.draft ?? 0} draft, and ${result.retired ?? 0} retired cost records were imported.`,
      );
      setFile(null);
    } catch (importError) {
      setError(
        importError instanceof Error
          ? importError.message
          : "The cost records could not be imported.",
      );
    } finally {
      setIsImporting(false);
    }
  }

  return (
    <section className="rounded-3xl border border-blue-200 bg-white p-5 shadow-sm sm:p-6">
      <p className="text-xs font-bold uppercase tracking-[0.16em] text-blue-700">
        Pricing administration
      </p>
      <h2 className="mt-2 text-xl font-bold text-slate-950">
        Import verified cost records
      </h2>
      <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600">
        Upload your tenant&apos;s private price matrix using the starter
        template. Draft rows may have empty prices, but verified rows require
        complete rates, an effective date, source evidence, and a reviewer.
      </p>
      <div className="mt-5 flex flex-wrap gap-3">
        <a
          href="/templates/garage-conversion-cost-records.csv"
          download
          className="inline-flex min-h-11 items-center justify-center rounded-full border border-blue-300 px-5 text-sm font-semibold text-blue-700 transition hover:bg-blue-50"
        >
          Download starter CSV
        </a>
        <label className="inline-flex min-h-11 cursor-pointer items-center justify-center rounded-full bg-blue-700 px-5 text-sm font-semibold text-white transition hover:bg-blue-800">
          Choose completed CSV
          <input
            type="file"
            accept=".csv,text/csv"
            onChange={chooseFile}
            className="sr-only"
          />
        </label>
      </div>
      {file ? (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-slate-50 p-4">
          <div>
            <p className="font-semibold text-slate-900">{file.name}</p>
            <p className="mt-1 text-xs text-slate-500">
              {Math.ceil(file.size / 1024).toLocaleString()} KB
            </p>
          </div>
          <button
            type="button"
            onClick={() => void importFile()}
            disabled={isImporting}
            className="min-h-11 rounded-full bg-emerald-700 px-5 text-sm font-semibold text-white transition hover:bg-emerald-800 disabled:cursor-wait disabled:opacity-60"
          >
            {isImporting ? "Validating and importing..." : "Validate and import"}
          </button>
        </div>
      ) : null}
      {summary ? (
        <p className="mt-4 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          {summary}
        </p>
      ) : null}
      {error ? (
        <p className="mt-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </p>
      ) : null}
      {validationErrors.length > 0 ? (
        <div className="mt-4 rounded-xl border border-red-200 bg-red-50 p-4">
          <h3 className="font-semibold text-red-950">
            Correct these CSV entries
          </h3>
          <ul className="mt-2 max-h-72 space-y-1 overflow-y-auto text-sm leading-6 text-red-800">
            {validationErrors.map((validationError, index) => (
              <li
                key={`${validationError.row}-${validationError.field}-${index}`}
              >
                Row {validationError.row}, {validationError.field}:{" "}
                {validationError.message}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
