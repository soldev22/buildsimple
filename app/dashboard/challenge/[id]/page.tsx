import type { Metadata } from "next";
import { Suspense } from "react";
import ProjectCostChallengePage from "../../../components/project-cost-challenge-page";

export const metadata: Metadata = {
  title: "Challenge project price | BuildSimple",
  description: "Explore project cost scenarios without changing the saved estimate.",
};

async function ChallengeProject({
  params,
}: PageProps<"/dashboard/challenge/[id]">) {
  const { id } = await params;
  return <ProjectCostChallengePage projectId={id} />;
}

export default function ChallengePage(
  props: PageProps<"/dashboard/challenge/[id]">,
) {
  return (
    <Suspense
      fallback={
        <main className="flex-1 bg-slate-50 py-16 text-center text-slate-600">
          Loading price challenge...
        </main>
      }
    >
      <ChallengeProject {...props} />
    </Suspense>
  );
}
