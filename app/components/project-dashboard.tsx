"use client";

import { signIn as authSignIn, signOut as authSignOut } from "next-auth/react";
import { useEffect, useState } from "react";
import CostRecordImporter from "./cost-record-importer";
import SavedProjectReports from "./saved-project-reports";
import AccountList from "./account-list";

type CloudSession = {
  email: string;
  role: "builder" | "client" | "platformAdministrator";
};

function roleName(role: CloudSession["role"]) {
  if (role === "platformAdministrator") {
    return "Platform administrator";
  }
  if (role === "builder") {
    return "Builder administrator";
  }
  return "Client account";
}

export default function ProjectDashboard() {
  const [session, setSession] = useState<CloudSession | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [authError, setAuthError] = useState("");

  useEffect(() => {
    async function loadSession() {
      try {
        const response = await fetch("/api/dimension-auth/session");
        const result = (await response.json()) as {
          session?: CloudSession | null;
          error?: string;
        };
        if (!response.ok) {
          throw new Error(
            result.error ?? "Your secure session could not be loaded.",
          );
        }
        setSession(result.session ?? null);
      } catch (error) {
        setAuthError(
          error instanceof Error
            ? error.message
            : "Your secure session could not be loaded.",
        );
      } finally {
        setIsLoading(false);
      }
    }

    void loadSession();
  }, []);

  async function beginAuthentication() {
    setAuthError("");
    try {
      await authSignIn(
        "microsoft-entra-id",
        { redirectTo: "/dashboard" },
        { prompt: "login" },
      );
    } catch (error) {
      setAuthError(
        error instanceof Error
          ? error.message
          : "Secure sign-in could not be started.",
      );
    }
  }

  if (isLoading) {
    return (
      <div className="rounded-3xl border border-blue-100 bg-white p-8 text-center shadow-xl shadow-blue-950/10">
        <p className="font-semibold text-blue-900">
          Checking your secure session...
        </p>
      </div>
    );
  }

  if (!session) {
    return (
      <div className="rounded-3xl border border-blue-100 bg-white p-8 text-center shadow-xl shadow-blue-950/10 sm:p-12">
        <span className="mx-auto flex size-12 items-center justify-center rounded-full bg-blue-100 text-sm font-bold text-blue-700">
          ID
        </span>
        <h2 className="mt-5 text-2xl font-bold text-slate-950">
          Sign in to your project dashboard
        </h2>
        <p className="mx-auto mt-3 max-w-xl leading-7 text-slate-600">
          Your reports, pictures, assessments, and saved measurements are
          private and available only after secure sign-in.
        </p>
        <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
          <button
            type="button"
            onClick={() => void beginAuthentication()}
            className="inline-flex min-h-12 items-center justify-center rounded-full bg-blue-700 px-6 font-semibold text-white transition hover:bg-blue-800"
          >
            Sign in
          </button>
          <button
            type="button"
            onClick={() => void beginAuthentication()}
            className="inline-flex min-h-12 items-center justify-center rounded-full border border-blue-200 bg-white px-6 font-semibold text-blue-700 transition hover:border-blue-600 hover:bg-blue-50"
          >
            Create account
          </button>
        </div>
        {authError ? (
          <p className="mt-4 text-sm font-medium text-red-700">{authError}</p>
        ) : null}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <section className="flex flex-col gap-4 rounded-3xl bg-blue-700 p-6 text-white shadow-xl shadow-blue-950/15 sm:flex-row sm:items-center sm:justify-between sm:p-8">
        <div>
          <p className="text-sm font-semibold uppercase tracking-[0.16em] text-blue-100">
            Secure account
          </p>
          <h2 className="mt-2 text-2xl font-bold">{session.email}</h2>
          <p className="mt-1 text-blue-100">{roleName(session.role)}</p>
        </div>
        <button
          type="button"
          onClick={() => void authSignOut({ redirectTo: "/dashboard" })}
          className="min-h-11 rounded-full border border-blue-300 px-5 text-sm font-semibold text-white transition hover:bg-blue-600"
        >
          Sign out
        </button>
      </section>

      {session.role === "platformAdministrator" ? (
        <AccountList />
      ) : null}

      {session.role === "builder" ||
      session.role === "platformAdministrator" ? (
        <CostRecordImporter />
      ) : null}

      <SavedProjectReports refreshKey={0} />
    </div>
  );
}
