import type { Metadata } from "next";
import ProjectDashboard from "../components/project-dashboard";

export const metadata: Metadata = {
  title: "Project dashboard | BuildSimple",
  description:
    "Securely open, edit, regenerate, and manage your BuildSimple project reports.",
};

export default function DashboardPage() {
  return (
    <main className="flex-1 bg-slate-50 py-12 sm:py-16">
      <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="mx-auto mb-10 max-w-3xl text-center">
          <p className="font-semibold text-blue-700">Your BuildSimple account</p>
          <h1 className="mt-2 text-4xl font-bold tracking-tight text-slate-950 sm:text-5xl">
            Project dashboard
          </h1>
          <p className="mt-4 text-lg leading-8 text-slate-600">
            Open saved reports, update project information and pictures, edit
            measurements, or permanently delete projects you no longer need.
          </p>
        </div>
        <ProjectDashboard />
      </div>
    </main>
  );
}
