"use client";

import { useEffect, useState } from "react";

type Account = {
  id: string;
  email: string;
  displayName: string | null;
  role: "builder" | "client" | "platformAdministrator";
  firstSeenAt: string;
  lastSeenAt: string;
};

function roleLabel(role: Account["role"]) {
  if (role === "platformAdministrator") {
    return "Platform administrator";
  }
  return role === "builder" ? "Builder administrator" : "Homeowner";
}

export default function AccountList() {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    async function loadAccounts() {
      try {
        const response = await fetch("/api/accounts");
        const result = (await response.json()) as {
          accounts?: Account[];
          error?: string;
        };
        if (!response.ok || !result.accounts) {
          throw new Error(result.error ?? "Accounts could not be loaded.");
        }
        setAccounts(result.accounts);
      } catch (loadError) {
        setError(
          loadError instanceof Error
            ? loadError.message
            : "Accounts could not be loaded.",
        );
      } finally {
        setIsLoading(false);
      }
    }
    void loadAccounts();
  }, []);

  return (
    <section className="rounded-3xl border border-blue-200 bg-white p-5 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-blue-700">
            Platform administration
          </p>
          <h2 className="mt-2 text-xl font-bold text-slate-950">
            Accounts that have signed in
          </h2>
        </div>
        <span className="rounded-full bg-blue-50 px-3 py-1 text-sm font-semibold text-blue-800">
          {accounts.length} {accounts.length === 1 ? "account" : "accounts"}
        </span>
      </div>
      <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600">
        The first date is when BuildSimple first recorded an authenticated
        sign-in. This list becomes complete for accounts from the moment the
        feature is deployed.
      </p>
      {isLoading ? (
        <p className="mt-4 text-sm text-slate-500">Loading accounts...</p>
      ) : error ? (
        <p className="mt-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </p>
      ) : accounts.length === 0 ? (
        <p className="mt-4 text-sm text-slate-500">
          No sign-ins have been recorded yet.
        </p>
      ) : (
        <div className="mt-5 overflow-x-auto">
          <table className="w-full min-w-[40rem] text-left text-sm">
            <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="py-3 pr-4 font-semibold">Account</th>
                <th className="py-3 pr-4 font-semibold">Role</th>
                <th className="py-3 pr-4 font-semibold">First sign-in</th>
                <th className="py-3 font-semibold">Last sign-in</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {accounts.map((account) => (
                <tr key={account.id}>
                  <td className="py-3 pr-4">
                    <p className="font-semibold text-slate-900">
                      {account.displayName || account.email}
                    </p>
                    {account.displayName ? (
                      <p className="mt-0.5 text-xs text-slate-500">
                        {account.email}
                      </p>
                    ) : null}
                  </td>
                  <td className="py-3 pr-4 text-slate-600">
                    {roleLabel(account.role)}
                  </td>
                  <td className="whitespace-nowrap py-3 pr-4 text-slate-600">
                    {new Intl.DateTimeFormat("en-GB", {
                      dateStyle: "medium",
                      timeStyle: "short",
                    }).format(new Date(account.firstSeenAt))}
                  </td>
                  <td className="whitespace-nowrap py-3 text-slate-600">
                    {new Intl.DateTimeFormat("en-GB", {
                      dateStyle: "medium",
                      timeStyle: "short",
                    }).format(new Date(account.lastSeenAt))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
