"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { CostEstimate } from "@/lib/cost-estimate";
import type { CostChallengeMessage } from "@/lib/cost-challenge";
import CostChallengeChat from "./cost-challenge-chat";

type ChallengeProject = {
  id: string;
  name: string;
  data: {
    assessment: { estimate: CostEstimate | null };
    costChallengeMessages: CostChallengeMessage[];
  };
};

export default function ProjectCostChallengePage({
  projectId,
}: {
  projectId: string;
}) {
  const [project, setProject] = useState<ChallengeProject | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    async function loadProject() {
      try {
        const response = await fetch(
          `/api/project-enquiries?id=${encodeURIComponent(projectId)}`,
        );
        const result = (await response.json()) as {
          enquiry?: ChallengeProject;
          error?: string;
        };
        if (!response.ok || !result.enquiry) {
          throw new Error(result.error ?? "The project could not be opened.");
        }
        if (!cancelled) {
          setProject(result.enquiry);
        }
      } catch (loadError) {
        if (!cancelled) {
          setError(
            loadError instanceof Error
              ? loadError.message
              : "The project could not be opened.",
          );
        }
      }
    }
    void loadProject();
    return () => {
      cancelled = true;
    };
  }, [projectId]);

  return (
    <main className="flex-1 bg-slate-50 py-12 sm:py-16">
      <div className="mx-auto w-full max-w-5xl px-4 sm:px-6 lg:px-8">
        <Link
          href="/dashboard"
          className="text-sm font-semibold text-blue-700 hover:text-blue-900"
        >
          ← Back to dashboard
        </Link>
        <div className="mt-5 rounded-3xl border border-blue-100 bg-white p-5 shadow-xl shadow-blue-950/10 sm:p-8">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-blue-700">
            Preview only
          </p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-950">
            Challenge the project price
          </h1>
          <p className="mt-3 leading-7 text-slate-600">
            Explore what-if changes without replacing the saved baseline
            estimate.
          </p>
          {error ? (
            <p className="mt-6 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">
              {error}
            </p>
          ) : !project ? (
            <p className="mt-6 text-sm text-slate-600">Loading project...</p>
          ) : project.data.assessment.estimate ? (
            <div className="mt-6">
              <h2 className="mb-4 text-xl font-bold text-slate-950">
                {project.name}
              </h2>
              <CostChallengeChat
                projectId={project.id}
                estimate={project.data.assessment.estimate}
                initialMessages={project.data.costChallengeMessages}
                onMessagesChange={(costChallengeMessages) =>
                  setProject((current) =>
                    current
                      ? {
                          ...current,
                          data: { ...current.data, costChallengeMessages },
                        }
                      : current,
                  )
                }
              />
            </div>
          ) : (
            <div className="mt-6 rounded-xl border border-amber-200 bg-amber-50 px-4 py-4 text-amber-950">
              <p className="text-sm leading-6">
                This report does not have a cost estimate yet. Return to the
                dashboard, select <strong>Edit</strong> for this report, open{" "}
                <strong>Cost estimate</strong>, select{" "}
                <strong>Include an early cost estimate</strong>, then save and
                regenerate the report.
              </p>
              <Link
                href="/dashboard"
                className="mt-3 inline-flex min-h-11 items-center rounded-full bg-blue-700 px-5 text-sm font-semibold text-white hover:bg-blue-800"
              >
                Go to saved reports
              </Link>
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
