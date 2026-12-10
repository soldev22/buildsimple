import type { Metadata } from "next";
import ProjectConversation from "../components/project-conversation";

export const metadata: Metadata = {
  title: "Plan a project | BuildSimple",
  description:
    "Create a secure building-project brief, assessment, and measured photo set.",
};

export default function PlanProjectPage() {
  return (
    <main className="flex-1 bg-slate-100 py-5 sm:py-8">
      <div className="mx-auto w-full max-w-5xl px-3 sm:px-6 lg:px-8">
        <ProjectConversation />
      </div>
    </main>
  );
}
