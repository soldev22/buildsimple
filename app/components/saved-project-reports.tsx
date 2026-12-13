"use client";

import Image from "next/image";
import Link from "next/link";
import { ChangeEvent, useEffect, useRef, useState } from "react";
import {
  calculateMidpointEstimate,
  type CostEstimate,
} from "@/lib/cost-estimate";
import type {
  CostChallengeMessage,
  CostChallengeScenario,
} from "@/lib/cost-challenge";
import type { PhotoMeasurementEvidence } from "@/lib/project-pricing";
import CostEstimateTable from "./cost-estimate-table";
import PhotoDimensioner, {
  type PhotoDimensionerHandle,
} from "./photo-dimensioner";
import ProjectSpacesEditor, {
  draftsToSpaces,
  parseManualFloorAreaDraft,
  spacesToDrafts,
  type SpaceDraft,
} from "./project-spaces-editor";
import {
  resolveProjectFloorAreaM2,
  type ProjectSpace,
} from "@/lib/project-spaces";

type SavedProject = {
  id: string;
  name: string;
  projectType: string;
  location: string;
  createdAt: string;
  updatedAt: string;
  estimatedTotal: number | null;
  reportUrl: string;
};

type ProjectPhoto = {
  blobName: string;
  originalName: string;
  contentType: string;
  description: string;
  observation: string;
  readUrl: string;
};

type ProjectData = {
  projectType: string;
  budget: string;
  timeline: string;
  propertyAge: string;
  buildType: string;
  location: string;
  requirements: string;
  contact: string;
  phone: string;
  addressLine: string;
  townOrCity: string;
  postcode: string;
  manualFloorAreaM2?: number | null;
  projectFloorAreaM2: number | null;
  projectSpaces?: ProjectSpace[];
  additionalInformation: string;
  imageDecision: "none" | "included";
  followUpAnswers: { question: string; answer: string }[];
  assessment: {
    summary: string;
    feasibility: string;
    risks: string[];
    recommendations: string[];
    estimate: CostEstimate | null;
    evidenceCheck: string[];
    estimateNotice: {
      reason: string;
      nextSteps: string[];
    } | null;
  };
  photos: ProjectPhoto[];
  measurementEvidence: PhotoMeasurementEvidence[];
  costChallengeMessages: CostChallengeMessage[];
  confirmed: true;
};

type EditableProject = SavedProject & {
  data: ProjectData;
};

type NewPhoto = {
  id: string;
  file: File;
  previewUrl: string;
  description: string;
  observation: string;
};

type SavedProjectReportsProps = {
  refreshKey: number;
};

const fieldClassName =
  "mt-2 min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-slate-950 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100";

async function fetchProjects() {
  const response = await fetch("/api/project-enquiries");
  const result = (await response.json()) as {
    enquiries?: SavedProject[];
    error?: string;
  };
  if (!response.ok || !result.enquiries) {
    throw new Error(
      result.error ?? "Your saved project reports could not be loaded.",
    );
  }
  return result.enquiries;
}

function contactName(contact: string) {
  return contact.replace(/\s*<[^>]+>\s*$/, "").trim();
}

function pounds(value: number) {
  return new Intl.NumberFormat("en-GB", {
    style: "currency",
    currency: "GBP",
    maximumFractionDigits: 0,
  }).format(value);
}

function midpointAmount(low: number, high: number) {
  return Math.round((low + high) / 2);
}

function scenarioDifference(
  scenario: CostChallengeScenario,
  estimate: CostEstimate,
) {
  const current = calculateMidpointEstimate(estimate).total;
  const preview = calculateMidpointEstimate(
    scenario.scenarioEstimate,
  ).total;
  const difference = preview - current;
  return difference < 0
    ? `Potential reduction ${pounds(Math.abs(difference))}`
    : difference > 0
      ? `Potential increase ${pounds(difference)}`
      : "No estimated cost change";
}

export default function SavedProjectReports({
  refreshKey,
}: SavedProjectReportsProps) {
  const [projects, setProjects] = useState<SavedProject[]>([]);
  const [editingProject, setEditingProject] =
    useState<EditableProject | null>(null);
  const [viewingProject, setViewingProject] =
    useState<EditableProject | null>(null);
  const [newPhotos, setNewPhotos] = useState<NewPhoto[]>([]);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [includeCostEstimate, setIncludeCostEstimate] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [costChallengeQuestion, setCostChallengeQuestion] = useState("");
  const [costChallengeError, setCostChallengeError] = useState("");
  const [isChallengingCost, setIsChallengingCost] = useState(false);
  const [activeEditSection, setActiveEditSection] = useState<1 | 2 | 3 | 4>(1);
  const [spaceDrafts, setSpaceDrafts] = useState<SpaceDraft[]>([]);
  const [manualFloorArea, setManualFloorArea] = useState("");
  const previewUrls = useRef(new Set<string>());
  const dimensionerRef = useRef<PhotoDimensionerHandle>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const enquiries = await fetchProjects();
        if (!cancelled) {
          setProjects(enquiries);
          setError("");
        }
      } catch (loadError) {
        if (!cancelled) {
          setError(
            loadError instanceof Error
              ? loadError.message
              : "Your saved project reports could not be loaded.",
          );
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [refreshKey]);

  useEffect(
    () => () => {
      previewUrls.current.forEach((url) => URL.revokeObjectURL(url));
      previewUrls.current.clear();
    },
    [],
  );

  async function refreshProjects() {
    setIsLoading(true);
    setError("");
    try {
      setProjects(await fetchProjects());
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "Your saved project reports could not be loaded.",
      );
    } finally {
      setIsLoading(false);
    }
  }

  function clearNewPhotos() {
    newPhotos.forEach((photo) => {
      URL.revokeObjectURL(photo.previewUrl);
      previewUrls.current.delete(photo.previewUrl);
    });
    setNewPhotos([]);
  }

  async function fetchProject(id: string) {
    const response = await fetch(
      `/api/project-enquiries?id=${encodeURIComponent(id)}`,
    );
    const result = (await response.json()) as {
      enquiry?: EditableProject;
      error?: string;
    };
    if (!response.ok || !result.enquiry) {
      throw new Error(result.error ?? "The project could not be opened.");
    }
    return result.enquiry;
  }

  async function viewProject(id: string) {
    setError("");
    setMessage("");
    try {
      setViewingProject(await fetchProject(id));
    } catch (openError) {
      setError(
        openError instanceof Error
          ? openError.message
          : "The project could not be opened.",
      );
    }
  }

  async function editProject(
    id: string,
    section: 1 | 2 | 3 | 4 = 1,
  ) {
    setError("");
    setMessage("");
    clearNewPhotos();
    try {
      const project = await fetchProject(id);
      setViewingProject(null);
      setEditingProject({
        ...project,
        data: {
          ...project.data,
          contact: contactName(project.data.contact),
        },
      });
      setIncludeCostEstimate(Boolean(project.data.assessment.estimate));
      setSpaceDrafts(spacesToDrafts(project.data.projectSpaces ?? []));
      setManualFloorArea(
        project.data.manualFloorAreaM2 != null
          ? String(project.data.manualFloorAreaM2)
          : "",
      );
      setCostChallengeQuestion("");
      setCostChallengeError("");
      setActiveEditSection(section);
    } catch (openError) {
      setError(
        openError instanceof Error
          ? openError.message
          : "The project could not be opened.",
      );
    }
  }

  function updateData(patch: Partial<ProjectData>) {
    setEditingProject((current) =>
      current
        ? {
            ...current,
            data: { ...current.data, ...patch },
          }
        : current,
    );
  }

  function updateAssessment(
    patch: Partial<ProjectData["assessment"]>,
  ) {
    setEditingProject((current) =>
      current
        ? {
            ...current,
            data: {
              ...current.data,
              assessment: { ...current.data.assessment, ...patch },
            },
          }
        : current,
    );
  }

  function addPhotos(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    const accepted = files.filter(
      (file) => file.type.startsWith("image/") && file.size <= 5 * 1024 * 1024,
    );
    if (accepted.length !== files.length) {
      setError("Use image files no larger than 5 MB.");
    }
    setNewPhotos((current) => [
      ...current,
      ...accepted.map((file) => {
        const previewUrl = URL.createObjectURL(file);
        previewUrls.current.add(previewUrl);
        return {
          id: crypto.randomUUID(),
          file,
          previewUrl,
          description: "",
          observation:
            "Photo added during project update. Review visible conditions with the appointed builder or designer.",
        };
      }),
    ]);
    event.target.value = "";
  }

  async function uploadPhoto(photo: NewPhoto): Promise<ProjectPhoto> {
    const prepareResponse = await fetch("/api/photo-upload", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fileName: photo.file.name,
        contentType: photo.file.type,
        size: photo.file.size,
      }),
    });
    const prepared = (await prepareResponse.json()) as {
      blobName?: string;
      uploadUrl?: string;
      error?: string;
    };
    if (!prepareResponse.ok || !prepared.blobName || !prepared.uploadUrl) {
      throw new Error(prepared.error ?? `${photo.file.name} could not be uploaded.`);
    }
    const uploadResponse = await fetch(prepared.uploadUrl, {
      method: "PUT",
      headers: {
        "x-ms-blob-type": "BlockBlob",
        "Content-Type": photo.file.type,
      },
      body: photo.file,
    });
    if (!uploadResponse.ok) {
      throw new Error(`${photo.file.name} could not be uploaded.`);
    }
    return {
      blobName: prepared.blobName,
      originalName: photo.file.name,
      contentType: photo.file.type,
      description: photo.description.trim(),
      observation: photo.observation.trim(),
      readUrl: photo.previewUrl,
    };
  }

  async function challengeCost() {
    const question = costChallengeQuestion.trim();
    if (!editingProject || !question || !editingProject.data.assessment.estimate) {
      return;
    }

    setIsChallengingCost(true);
    setCostChallengeError("");
    try {
      const response = await fetch("/api/project-cost-challenge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId: editingProject.id,
          question,
        }),
      });
      const result = (await response.json()) as {
        messages?: CostChallengeMessage[];
        error?: string;
      };
      if (!response.ok || !result.messages) {
        throw new Error(
          result.error ?? "That cost scenario could not be compared.",
        );
      }
      updateData({
        costChallengeMessages: [
          ...editingProject.data.costChallengeMessages,
          ...result.messages,
        ],
      });
      setCostChallengeQuestion("");
    } catch (challengeError) {
      setCostChallengeError(
        challengeError instanceof Error
          ? challengeError.message
          : "That cost scenario could not be compared.",
      );
    } finally {
      setIsChallengingCost(false);
    }
  }

  async function saveProject() {
    if (!editingProject) {
      return;
    }
    if (
      newPhotos.some(
        (photo) => !photo.description.trim() || !photo.observation.trim(),
      )
    ) {
      setError("Add a description and report observation for every new photo.");
      return;
    }
    const { spaces: projectSpaces, error: spaceError } =
      draftsToSpaces(spaceDrafts);
    const manualArea = parseManualFloorAreaDraft(manualFloorArea);
    if (spaceError || manualArea.error) {
      setError(spaceError || manualArea.error);
      setActiveEditSection(1);
      return;
    }
    if (
      includeCostEstimate &&
      !editingProject.data.assessment.estimate &&
      projectSpaces.length === 0
    ) {
      setError(
        "A cost estimate needs the length, width and height of at least one space. Add them under Measurements and fixtures.",
      );
      setActiveEditSection(1);
      return;
    }
    const manualFloorAreaM2 = manualArea.value;
    const projectFloorAreaM2 = resolveProjectFloorAreaM2(
      manualFloorAreaM2,
      projectSpaces,
    );
    setIsSaving(true);
    setError("");
    setMessage("");
    try {
      const uploadedPhotos = await Promise.all(newPhotos.map(uploadPhoto));
      let estimate = editingProject.data.assessment.estimate;
      let evidenceCheck = editingProject.data.assessment.evidenceCheck;
      let estimateNotice = editingProject.data.assessment.estimateNotice;
      const currentMeasurementEvidence =
        dimensionerRef.current?.getMeasurementEvidence() ?? [];
      const measurementEvidence = [
        ...editingProject.data.photos,
        ...newPhotos,
      ].map((photo) => {
        const originalName =
          "originalName" in photo ? photo.originalName : photo.file.name;
        return (
          currentMeasurementEvidence.find(
            (evidence) => evidence.originalName === originalName,
          ) ??
          editingProject.data.measurementEvidence.find(
            (evidence) => evidence.originalName === originalName,
          ) ?? {
            originalName,
            hasReference: false,
            referenceMm: null,
            measurementCount: 0,
          }
        );
      });
      if (includeCostEstimate && !estimate) {
        const estimateResponse = await fetch("/api/project-assessment", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            mode: "estimate",
            brief: {
              projectType: editingProject.data.projectType,
              budget: editingProject.data.budget,
              timeline: editingProject.data.timeline,
              propertyAge: editingProject.data.propertyAge,
              buildType: editingProject.data.buildType,
              location: editingProject.data.location,
              requirements: editingProject.data.requirements,
            },
            followUpAnswers: editingProject.data.followUpAnswers,
            photoEvidence: [
              ...editingProject.data.photos.map((photo) => ({
                originalName: photo.originalName,
                description: photo.description,
                observation: photo.observation,
              })),
              ...newPhotos.map((photo) => ({
                originalName: photo.file.name,
                description: photo.description,
                observation: photo.observation,
              })),
            ],
            measurementEvidence,
            projectSpaces,
          }),
        });
        const estimateResult = (await estimateResponse.json()) as {
          estimate?: CostEstimate;
          evidenceCheck?: string[];
          estimateNotice?: {
            reason: string;
            nextSteps: string[];
          } | null;
          error?: string;
        };
        if (
          !estimateResponse.ok ||
          !estimateResult.evidenceCheck ||
          (!estimateResult.estimate && !estimateResult.estimateNotice)
        ) {
          throw new Error(
            estimateResult.error ?? "The cost estimate could not be generated.",
          );
        }
        estimate = estimateResult.estimate ?? null;
        evidenceCheck = estimateResult.evidenceCheck;
        estimateNotice = estimateResult.estimateNotice ?? null;
      }

      const response = await fetch("/api/project-enquiries", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: editingProject.id,
          data: {
            ...editingProject.data,
            measurementEvidence,
            projectSpaces,
            manualFloorAreaM2,
            projectFloorAreaM2,
            imageDecision:
              editingProject.data.photos.length + uploadedPhotos.length > 0
                ? "included"
                : "none",
            assessment: {
              ...editingProject.data.assessment,
              estimate: includeCostEstimate ? estimate : null,
              evidenceCheck: includeCostEstimate
                ? evidenceCheck
                : [],
              estimateNotice: includeCostEstimate
                ? estimateNotice
                : null,
              risks: editingProject.data.assessment.risks
                .map((item) => item.trim())
                .filter(Boolean),
              recommendations:
                editingProject.data.assessment.recommendations
                  .map((item) => item.trim())
                  .filter(Boolean),
            },
            followUpAnswers: editingProject.data.followUpAnswers.filter(
              (answer) => answer.question.trim() && answer.answer.trim(),
            ),
            photos: [
              ...editingProject.data.photos.map((photo) => ({
                blobName: photo.blobName,
                originalName: photo.originalName,
                contentType: photo.contentType,
                description: photo.description,
                observation: photo.observation,
              })),
              ...uploadedPhotos.map((photo) => ({
                blobName: photo.blobName,
                originalName: photo.originalName,
                contentType: photo.contentType,
                description: photo.description,
                observation: photo.observation,
              })),
            ],
          },
        }),
      });
      const result = (await response.json()) as {
        updated?: boolean;
        cleanupWarning?: string;
        error?: string;
      };
      if (!response.ok || !result.updated) {
        throw new Error(result.error ?? "The project could not be updated.");
      }
      try {
        await dimensionerRef.current?.saveToProject(editingProject.id);
      } catch (measurementError) {
        throw new Error(
          measurementError instanceof Error
            ? `The report was updated, but its photo measurements were not saved: ${measurementError.message}`
            : "The report was updated, but its photo measurements were not saved.",
        );
      }
      clearNewPhotos();
      setEditingProject(null);
      setMessage(
        result.cleanupWarning ??
          "Project updated and the corporate PDF was regenerated.",
      );
      await refreshProjects();
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : "The project could not be updated.",
      );
    } finally {
      setIsSaving(false);
    }
  }

  async function deleteProject(project: SavedProject) {
    if (
      !window.confirm(
        `Permanently delete "${project.name}", its PDF, project photos, and all saved measurements? This cannot be undone.`,
      )
    ) {
      return;
    }
    setDeletingId(project.id);
    setError("");
    setMessage("");
    try {
      const response = await fetch(
        `/api/project-enquiries?id=${encodeURIComponent(project.id)}`,
        { method: "DELETE" },
      );
      const result = (await response.json()) as {
        deleted?: boolean;
        error?: string;
      };
      if (!response.ok || !result.deleted) {
        throw new Error(result.error ?? "The project could not be deleted.");
      }
      if (editingProject?.id === project.id) {
        clearNewPhotos();
        setEditingProject(null);
      }
      setProjects((current) =>
        current.filter((item) => item.id !== project.id),
      );
      setMessage("The project and all associated files were permanently deleted.");
    } catch (deleteError) {
      setError(
        deleteError instanceof Error
          ? deleteError.message
          : "The project could not be deleted.",
      );
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <section className="mb-6 rounded-2xl border border-blue-100 bg-white p-4 shadow-sm sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-blue-600">
            Your account
          </p>
          <h2 className="mt-1 text-lg font-bold text-slate-950">
            Saved project reports
          </h2>
        </div>
        <button
          type="button"
          onClick={() => void refreshProjects()}
          disabled={isLoading}
          className="rounded-full border border-blue-200 px-4 py-2 text-sm font-semibold text-blue-700 transition hover:border-blue-600 hover:bg-blue-50 disabled:cursor-wait disabled:opacity-60"
        >
          {isLoading ? "Refreshing..." : "Refresh"}
        </button>
      </div>

      {message ? (
        <p className="mt-4 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          {message}
        </p>
      ) : null}
      {error ? (
        <p className="mt-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </p>
      ) : null}

      {projects.length > 0 ? (
        <div className="mt-4 grid gap-3">
          {projects.map((project) => (
            <article
              key={project.id}
              className="rounded-xl border border-slate-200 bg-slate-50 p-4"
            >
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h3 className="font-semibold text-slate-900">
                    {project.name}
                  </h3>
                  <p className="mt-1 text-base font-bold text-blue-800">
                    {project.estimatedTotal === null
                      ? "No project estimate yet"
                      : `Estimated total ${pounds(project.estimatedTotal)}`}
                  </p>
                  <p className="mt-1 text-sm text-slate-600">
                    Updated{" "}
                    {new Intl.DateTimeFormat("en-GB", {
                      dateStyle: "medium",
                    }).format(new Date(project.updatedAt))}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void viewProject(project.id)}
                    className="inline-flex min-h-10 items-center justify-center rounded-full bg-blue-700 px-4 text-sm font-semibold text-white transition hover:bg-blue-800"
                  >
                    Read report
                  </button>
                  <a
                    href={project.reportUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex min-h-10 items-center justify-center rounded-full border border-blue-300 px-4 text-sm font-semibold text-blue-700 hover:bg-blue-50"
                  >
                    Open PDF
                  </a>
                  <button
                    type="button"
                    onClick={() => void editProject(project.id)}
                    className="min-h-10 rounded-full border border-blue-300 px-4 text-sm font-semibold text-blue-700 hover:bg-blue-50"
                  >
                    Edit
                  </button>
                  <Link
                    href={`/dashboard/challenge/${project.id}`}
                    className="inline-flex min-h-10 items-center justify-center rounded-full border border-blue-300 px-4 text-sm font-semibold text-blue-700 hover:bg-blue-50"
                  >
                    Challenge price
                  </Link>
                  <button
                    type="button"
                    onClick={() => void deleteProject(project)}
                    disabled={deletingId === project.id}
                    className="min-h-10 rounded-full border border-red-300 px-4 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:cursor-wait disabled:opacity-60"
                  >
                    {deletingId === project.id ? "Deleting..." : "Delete"}
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      ) : isLoading ? (
        <p className="mt-4 text-sm text-slate-500">
          Loading your saved reports...
        </p>
      ) : (
        <p className="mt-4 text-sm leading-6 text-slate-500">
          Your completed project reports will remain available here after you
          sign out and return.
        </p>
      )}

      {viewingProject ? (
        <section className="mt-6 overflow-hidden rounded-2xl border border-blue-200 bg-white shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-blue-100 bg-blue-50 px-4 py-4 sm:px-6">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-blue-700">
                Project report
              </p>
              <h3 className="mt-1 text-xl font-bold text-slate-950">
                {viewingProject.name}
              </h3>
            </div>
            <div className="flex flex-wrap gap-2">
              <a
                href={viewingProject.reportUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-10 items-center rounded-full border border-blue-300 bg-white px-4 text-sm font-semibold text-blue-700 hover:bg-blue-50"
              >
                Open PDF separately
              </a>
              <button
                type="button"
                onClick={() => setViewingProject(null)}
                className="min-h-10 rounded-full border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Close report
              </button>
            </div>
          </div>
          <iframe
            src={viewingProject.reportUrl}
            title={`${viewingProject.name} report`}
            className="h-[72vh] min-h-[36rem] w-full bg-slate-100"
          />
          <div className="border-t border-blue-200 bg-blue-50/40 p-4 sm:p-6">
            {viewingProject.data.assessment.estimate ? (
              <Link
                href={`/dashboard/challenge/${viewingProject.id}`}
                className="inline-flex min-h-11 items-center rounded-full bg-blue-700 px-5 text-sm font-semibold text-white hover:bg-blue-800"
              >
                Open price challenge page
              </Link>
            ) : (
              <div className="rounded-xl bg-white px-4 py-4">
                <p className="text-sm leading-6 text-slate-700">
                  This report does not have a cost estimate yet. Add one before
                  asking cost what-if questions.
                </p>
                <button
                  type="button"
                  onClick={() => void editProject(viewingProject.id, 3)}
                  className="mt-3 inline-flex min-h-11 items-center rounded-full bg-blue-700 px-5 text-sm font-semibold text-white hover:bg-blue-800"
                >
                  Add cost estimate
                </button>
                <p className="mt-2 text-xs leading-5 text-slate-500">
                  Select “Include an early cost estimate,” then save and
                  regenerate the report.
                </p>
              </div>
            )}
          </div>
        </section>
      ) : null}

      {editingProject ? (
        <div className="mt-6 rounded-2xl border border-blue-200 bg-blue-50/50 p-4 sm:p-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-blue-600">
                Editing saved project
              </p>
              <h3 className="mt-1 text-xl font-bold text-slate-950">
                {editingProject.name}
              </h3>
              <p className="mt-2 text-sm leading-6 text-slate-600">
                Saving regenerates the corporate PDF and keeps every retained
                or newly uploaded image in the report.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                clearNewPhotos();
                setEditingProject(null);
              }}
              className="font-semibold text-slate-600 hover:text-slate-950"
            >
              Close
            </button>
          </div>

          <div
            className="mt-6 grid gap-2 sm:grid-cols-2 lg:grid-cols-4"
            role="tablist"
            aria-label="Report editing sections"
          >
            {(
              [
                [1, "Provided information"],
                [2, "Assessment"],
                [3, "Cost estimate"],
              ] as const
            ).map(([section, label]) => (
              <button
                key={section}
                type="button"
                role="tab"
                id={`edit-section-${section}-tab`}
                aria-controls={`edit-section-${section}`}
                aria-selected={activeEditSection === section}
                onClick={() => setActiveEditSection(section)}
                className={
                  activeEditSection === section
                    ? "min-h-12 rounded-xl bg-blue-700 px-4 py-3 text-left text-sm font-bold text-white shadow-sm"
                    : "min-h-12 rounded-xl border border-blue-200 bg-white px-4 py-3 text-left text-sm font-semibold text-blue-800 transition hover:border-blue-500 hover:bg-blue-50"
                }
              >
                <span className="mr-2 opacity-80">{section}.</span>
                {label}
              </button>
            ))}
          </div>

          <section
            id="edit-section-1"
            role="tabpanel"
            aria-labelledby="edit-section-1-tab"
            hidden={activeEditSection !== 1}
            className="mt-4 rounded-2xl border-2 border-blue-200 bg-white p-4 shadow-sm sm:p-6"
          >
            <div className="flex items-start gap-3">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-blue-700 text-sm font-bold text-white">
                1
              </span>
              <div>
                <h4 className="text-lg font-bold text-slate-950">
                  Provided project information
                </h4>
                <p className="mt-1 text-sm leading-6 text-slate-600">
                  Review and edit the details and answers originally provided
                  for this project.
                </p>
              </div>
            </div>

          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            {(
              [
                ["projectType", "Project type"],
                ["budget", "Budget"],
                ["timeline", "Timeline"],
                ["propertyAge", "Property age"],
                ["buildType", "Main construction"],
                ["location", "Location"],
                ["contact", "Contact name"],
                ["phone", "Phone number"],
                ["addressLine", "Address line"],
                ["townOrCity", "Town or city"],
                ["postcode", "Postcode"],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="text-sm font-semibold text-slate-800">
                {label}
                <input
                  value={editingProject.data[key]}
                  onChange={(event) =>
                    updateData({ [key]: event.target.value })
                  }
                  className={fieldClassName}
                />
              </label>
            ))}
          </div>
          <div className="mt-4">
            <p className="text-sm font-semibold text-slate-800">
              Measurements and fixtures
            </p>
            <div className="mt-2">
              <ProjectSpacesEditor
                value={spaceDrafts}
                onChange={setSpaceDrafts}
                manualFloorArea={manualFloorArea}
                onManualFloorAreaChange={setManualFloorArea}
              />
            </div>
          </div>
          <label className="mt-4 block text-sm font-semibold text-slate-800">
            Requirements
            <textarea
              value={editingProject.data.requirements}
              onChange={(event) =>
                updateData({ requirements: event.target.value })
              }
              rows={5}
              className={fieldClassName}
            />
          </label>
          <label className="mt-4 block text-sm font-semibold text-slate-800">
            Additional notes
            <textarea
              value={editingProject.data.additionalInformation}
              onChange={(event) =>
                updateData({ additionalInformation: event.target.value })
              }
              rows={3}
              className={fieldClassName}
            />
          </label>

          <div className="mt-6 border-t border-blue-200 pt-5">
            <h4 className="font-bold text-slate-950">Clarifications</h4>
            <div className="mt-3 space-y-4">
              {editingProject.data.followUpAnswers.map((answer, index) => (
                <div key={`${index}-${answer.question}`} className="rounded-xl bg-white p-4">
                  <label className="text-sm font-semibold text-slate-800">
                    Question
                    <textarea
                      value={answer.question}
                      onChange={(event) => {
                        const answers = [
                          ...editingProject.data.followUpAnswers,
                        ];
                        answers[index] = {
                          ...answers[index],
                          question: event.target.value,
                        };
                        updateData({ followUpAnswers: answers });
                      }}
                      rows={2}
                      className={fieldClassName}
                    />
                  </label>
                  <label className="mt-3 block text-sm font-semibold text-slate-800">
                    Answer
                    <textarea
                      value={answer.answer}
                      onChange={(event) => {
                        const answers = [
                          ...editingProject.data.followUpAnswers,
                        ];
                        answers[index] = {
                          ...answers[index],
                          answer: event.target.value,
                        };
                        updateData({ followUpAnswers: answers });
                      }}
                      rows={3}
                      className={fieldClassName}
                    />
                  </label>
                </div>
              ))}
            </div>
          </div>
          </section>

          <section
            id="edit-section-2"
            role="tabpanel"
            aria-labelledby="edit-section-2-tab"
            hidden={activeEditSection !== 2}
            className="mt-4 rounded-2xl border-2 border-blue-200 bg-white p-4 shadow-sm sm:p-6"
          >
            <div className="flex items-start gap-3">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-blue-700 text-sm font-bold text-white">
                2
              </span>
              <div>
                <h4 className="text-lg font-bold text-slate-950">
                  BuildSimple assessment
                </h4>
                <p className="mt-1 text-sm leading-6 text-slate-600">
                  Review and edit the assessment, risks, and recommended next
                  steps.
                </p>
              </div>
            </div>
            <label className="mt-3 block text-sm font-semibold text-slate-800">
              Summary
              <textarea
                value={editingProject.data.assessment.summary}
                onChange={(event) =>
                  updateAssessment({ summary: event.target.value })
                }
                rows={4}
                className={fieldClassName}
              />
            </label>
            <label className="mt-3 block text-sm font-semibold text-slate-800">
              Feasibility
              <textarea
                value={editingProject.data.assessment.feasibility}
                onChange={(event) =>
                  updateAssessment({ feasibility: event.target.value })
                }
                rows={2}
                className={fieldClassName}
              />
            </label>
            <div className="mt-3 grid gap-4 sm:grid-cols-2">
              <label className="text-sm font-semibold text-slate-800">
                Risks (one per line)
                <textarea
                  value={editingProject.data.assessment.risks.join("\n")}
                  onChange={(event) =>
                    updateAssessment({ risks: event.target.value.split("\n") })
                  }
                  rows={5}
                  className={fieldClassName}
                />
              </label>
              <label className="text-sm font-semibold text-slate-800">
                Recommendations (one per line)
                <textarea
                  value={editingProject.data.assessment.recommendations.join(
                    "\n",
                  )}
                  onChange={(event) =>
                    updateAssessment({
                      recommendations: event.target.value.split("\n"),
                    })
                  }
                  rows={5}
                  className={fieldClassName}
                />
              </label>
            </div>
          </section>

          <section
            id="edit-section-3"
            role="tabpanel"
            aria-labelledby="edit-section-3-tab"
            hidden={activeEditSection !== 3}
            className="mt-4 rounded-2xl border-2 border-blue-200 bg-white p-4 shadow-sm sm:p-6"
          >
            <div className="flex items-start gap-3">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-blue-700 text-sm font-bold text-white">
                3
              </span>
              <div>
                <h4 className="text-lg font-bold text-slate-950">
                  Cost estimate
                </h4>
                <p className="mt-1 text-sm leading-6 text-slate-600">
                  Review the estimated work packages or request pricing when
                  the report is regenerated.
                </p>
              </div>
            </div>
            <label className="mt-4 flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 bg-white p-4 text-sm leading-6 text-slate-700">
              <input
                type="checkbox"
                checked={includeCostEstimate}
                onChange={(event) =>
                  setIncludeCostEstimate(event.target.checked)
                }
                className="mt-0.5 size-5 shrink-0 accent-blue-700"
              />
              <span>
                <strong className="block font-semibold text-slate-950">
                  Include an early cost estimate in the report
                </strong>
                Select this to generate pricing when the corporate PDF is
                regenerated. BuildSimple first compares the answers with the
                photo observations and records material mismatches. Clear it
                to create the report without pricing.
              </span>
            </label>
            {editingProject.data.assessment.estimateNotice ? (
              <div className="mt-4 rounded-xl border-2 border-amber-300 bg-amber-50 p-4 text-amber-950">
                <h5 className="font-bold">
                  More information is needed for a meaningful estimate
                </h5>
                <p className="mt-2 text-sm leading-6">
                  {editingProject.data.assessment.estimateNotice.reason}
                </p>
                <p className="mt-3 text-sm font-semibold">
                  Please provide the following:
                </p>
                <ul className="mt-2 space-y-1 text-sm leading-6">
                  {editingProject.data.assessment.estimateNotice.nextSteps.map(
                    (step) => (
                      <li key={step}>• {step}</li>
                    ),
                  )}
                </ul>
                <div className="mt-4 rounded-lg border border-amber-300 bg-white/70 p-3">
                  <p className="text-sm font-bold">
                    Where to add this information
                  </p>
                  <ul className="mt-2 space-y-1 text-sm leading-6">
                    <li>
                      • Add room sizes (length × width × height) and fixture
                      counts such as sockets, lights and switches under
                      <strong> Measurements and fixtures</strong>.
                    </li>
                    <li>
                      • Add specifications and scope decisions to
                      <strong> Requirements</strong> or{" "}
                      <strong>Additional notes</strong>.
                    </li>
                    <li>
                      • Use <strong>Add pictures</strong> for elevation and
                      interior photos, then describe what each image shows.
                    </li>
                    <li>
                      • Use <strong>Scale this image</strong> to add known
                      dimensions and measurement lines to each relevant photo.
                    </li>
                  </ul>
                  <button
                    type="button"
                    onClick={() => setActiveEditSection(1)}
                    className="mt-3 inline-flex min-h-10 items-center rounded-full bg-amber-900 px-4 text-sm font-semibold text-white hover:bg-amber-950"
                  >
                    Go to project details and photos
                  </button>
                </div>
              </div>
            ) : null}
            {includeCostEstimate &&
            editingProject.data.assessment.estimate ? (
              <div className="mt-4">
                {editingProject.data.assessment.evidenceCheck.length > 0 ? (
                  <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-4">
                    <h5 className="font-semibold text-amber-950">
                      Evidence check before the estimate
                    </h5>
                    <ul className="mt-2 space-y-1 text-sm leading-6 text-amber-900">
                      {editingProject.data.assessment.evidenceCheck.map(
                        (finding) => (
                          <li key={finding}>• {finding}</li>
                        ),
                      )}
                    </ul>
                  </div>
                ) : null}
                <CostEstimateTable
                  estimate={editingProject.data.assessment.estimate}
                />
              </div>
            ) : includeCostEstimate ? (
              <p className="mt-4 rounded-xl bg-blue-50 px-4 py-3 text-sm text-blue-800">
                The detailed estimate will be generated when you save and
                regenerate this report.
              </p>
            ) : null}
          </section>

          {editingProject.data.assessment.estimate ? (
            <section
              id="edit-section-4"
              role="tabpanel"
              aria-labelledby="edit-section-4-tab"
              hidden={activeEditSection !== 4}
              className="mt-4 rounded-2xl border-2 border-blue-200 bg-white p-4 shadow-sm sm:p-6"
            >
              <div className="flex items-start gap-3">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-blue-700 text-sm font-bold text-white">
                  4
                </span>
                <div>
                  <p className="text-xs font-bold uppercase tracking-[0.16em] text-blue-700">
                    Preview only
                  </p>
                  <h4 className="mt-1 text-lg font-bold text-slate-950">
                    Challenge prices and have a conversation
                  </h4>
                  <p className="mt-2 text-sm leading-6 text-slate-600">
                    Ask what would happen if the scope changed. Comparisons are
                    saved with the project but never replace the report
                    estimate. Potential regulatory, accessibility, safety, and
                    planning constraints will be highlighted.
                  </p>
                </div>
              </div>

              {editingProject.data.costChallengeMessages.length > 0 ? (
                <div className="mt-4 max-h-[34rem] space-y-3 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-3 sm:p-4">
                  {editingProject.data.costChallengeMessages.map((message) => (
                    <article
                      key={message.id}
                      className={
                        message.role === "user"
                          ? "ml-auto max-w-[88%] rounded-2xl bg-blue-700 px-4 py-3 text-sm leading-6 text-white"
                          : "mr-auto max-w-[96%] rounded-2xl bg-slate-100 px-4 py-3 text-sm leading-6 text-slate-800"
                      }
                    >
                      <p>{message.content}</p>
                      {message.scenario ? (
                        <div className="mt-3 space-y-3 border-t border-slate-300 pt-3">
                          {message.scenario.adjustments.length > 0 ? (
                            <>
                              <div className="grid gap-2 sm:grid-cols-2">
                                <div className="rounded-xl bg-white p-3">
                                  <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                                    Original total
                                  </span>
                                  <strong className="mt-1 block text-slate-950">
                                    {pounds(
                                      calculateMidpointEstimate(
                                        editingProject.data.assessment.estimate!,
                                      ).total,
                                    )}
                                  </strong>
                                </div>
                                <div className="rounded-xl bg-white p-3">
                                  <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                                    Scenario total
                                  </span>
                                  <strong className="mt-1 block text-slate-950">
                                    {pounds(
                                      calculateMidpointEstimate(
                                        message.scenario.scenarioEstimate,
                                      ).total,
                                    )}
                                  </strong>
                                </div>
                              </div>
                              <p className="font-semibold text-blue-800">
                                {scenarioDifference(
                                  message.scenario,
                                  editingProject.data.assessment.estimate!,
                                )}
                              </p>
                              <div className="space-y-2">
                                {message.scenario.adjustments.map((adjustment) => (
                                  <div
                                    key={`${adjustment.itemIndex}-${adjustment.category}`}
                                    className="rounded-xl bg-white p-3"
                                  >
                                    <p className="font-semibold text-slate-950">
                                      {adjustment.category}
                                    </p>
                                    <p className="mt-1 text-xs text-slate-600">
                                      {pounds(
                                        midpointAmount(
                                          adjustment.currentLow,
                                          adjustment.currentHigh,
                                        ),
                                      )}{" "}
                                      becomes{" "}
                                      {pounds(
                                        midpointAmount(
                                          adjustment.scenarioLow,
                                          adjustment.scenarioHigh,
                                        ),
                                      )}
                                    </p>
                                    <p className="mt-1 text-xs text-slate-600">
                                      {adjustment.rationale}
                                    </p>
                                  </div>
                                ))}
                              </div>
                            </>
                          ) : (
                            <p className="rounded-xl bg-white p-3 text-slate-700">
                              No defensible numeric change was made to the
                              estimate.
                            </p>
                          )}
                          {message.scenario.warnings.length > 0 ? (
                            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-amber-950">
                              <p className="font-semibold">Checks required</p>
                              <ul className="mt-1 space-y-1 text-xs">
                                {message.scenario.warnings.map((warning) => (
                                  <li key={warning}>• {warning}</li>
                                ))}
                              </ul>
                            </div>
                          ) : null}
                        </div>
                      ) : null}
                    </article>
                  ))}
                </div>
              ) : null}

              <form
                className="mt-4"
                onSubmit={(event) => {
                  event.preventDefault();
                  void challengeCost();
                }}
              >
                <label className="block text-sm font-semibold text-slate-800">
                  Ask a what-if question
                  <textarea
                    value={costChallengeQuestion}
                    onChange={(event) =>
                      setCostChallengeQuestion(event.target.value)
                    }
                    rows={3}
                    maxLength={2_000}
                    placeholder="For example: What changes if we do not make the new space wheelchair accessible?"
                    className={fieldClassName}
                  />
                </label>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                  <span className="text-xs text-slate-500">
                    {costChallengeQuestion.length.toLocaleString()} / 2,000
                  </span>
                  <button
                    type="submit"
                    disabled={
                      !costChallengeQuestion.trim() || isChallengingCost
                    }
                    className="min-h-11 rounded-full bg-blue-700 px-5 text-sm font-semibold text-white transition hover:bg-blue-800 disabled:cursor-wait disabled:bg-slate-400"
                  >
                    {isChallengingCost
                      ? "Comparing scenario..."
                      : "Compare costs"}
                  </button>
                </div>
                {costChallengeError ? (
                  <p
                    className="mt-3 rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700"
                    role="alert"
                  >
                    {costChallengeError}
                  </p>
                ) : null}
              </form>
            </section>
          ) : (
            <section
              id="edit-section-4"
              role="tabpanel"
              aria-labelledby="edit-section-4-tab"
              hidden={activeEditSection !== 4}
              className="mt-4 rounded-2xl border-2 border-blue-200 bg-white p-4 shadow-sm sm:p-6"
            >
              <div className="flex items-start gap-3">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-blue-700 text-sm font-bold text-white">
                  4
                </span>
                <div>
                  <h4 className="text-lg font-bold text-slate-950">
                    Challenge prices and have a conversation
                  </h4>
                  <p className="mt-2 text-sm leading-6 text-slate-600">
                    Add a cost estimate in section 3 and save the report before
                    starting a price conversation.
                  </p>
                </div>
              </div>
            </section>
          )}

          <section
            hidden={activeEditSection !== 1}
            className="mt-6 rounded-2xl border border-slate-200 bg-slate-50 p-4 sm:p-6"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h4 className="font-bold text-slate-950">
                  Supporting project images
                </h4>
                <p className="mt-1 text-sm text-slate-600">
                  Edit descriptions, remove images, or add more pictures.
                </p>
              </div>
              <label className="cursor-pointer rounded-full bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800">
                Add pictures
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={addPhotos}
                  className="sr-only"
                />
              </label>
            </div>
            <div className="mt-4 grid gap-4 md:grid-cols-2">
              {editingProject.data.photos.map((photo) => (
                <article key={photo.blobName} className="rounded-xl bg-white p-4">
                  <Image
                    src={photo.readUrl}
                    alt={photo.description}
                    width={640}
                    height={400}
                    unoptimized
                    className="aspect-video w-full rounded-lg object-cover"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      void dimensionerRef.current
                        ?.openProjectPhoto(
                          editingProject.id,
                          photo.originalName,
                        )
                        .catch((measurementError) =>
                          setError(
                            measurementError instanceof Error
                              ? measurementError.message
                              : "That image could not be opened for scaling.",
                          ),
                        )
                    }
                    className="mt-3 text-sm font-semibold text-blue-700 underline decoration-blue-300 underline-offset-4 hover:text-blue-900"
                  >
                    Scale this image
                  </button>
                  <label className="mt-3 block text-sm font-semibold text-slate-800">
                    Description
                    <textarea
                      value={photo.description}
                      onChange={(event) =>
                        updateData({
                          photos: editingProject.data.photos.map((item) =>
                            item.blobName === photo.blobName
                              ? { ...item, description: event.target.value }
                              : item,
                          ),
                        })
                      }
                      rows={2}
                      className={fieldClassName}
                    />
                  </label>
                  <label className="mt-3 block text-sm font-semibold text-slate-800">
                    Report observation
                    <textarea
                      value={photo.observation}
                      onChange={(event) =>
                        updateData({
                          photos: editingProject.data.photos.map((item) =>
                            item.blobName === photo.blobName
                              ? { ...item, observation: event.target.value }
                              : item,
                          ),
                        })
                      }
                      rows={3}
                      className={fieldClassName}
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      updateData({
                        photos: editingProject.data.photos.filter(
                          (item) => item.blobName !== photo.blobName,
                        ),
                      })
                    }
                    className="mt-3 text-sm font-semibold text-red-700"
                  >
                    Remove picture
                  </button>
                </article>
              ))}
              {newPhotos.map((photo) => (
                <article key={photo.id} className="rounded-xl bg-white p-4">
                  <Image
                    src={photo.previewUrl}
                    alt={photo.description || photo.file.name}
                    width={640}
                    height={400}
                    unoptimized
                    className="aspect-video w-full rounded-lg object-cover"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      void dimensionerRef.current
                        ?.addPhotoFile(photo.file)
                        .then(() =>
                          document
                            .getElementById("photo-measurement-editor")
                            ?.scrollIntoView({
                              behavior: "smooth",
                              block: "start",
                            }),
                        )
                    }
                    className="mt-3 text-sm font-semibold text-blue-700 underline decoration-blue-300 underline-offset-4 hover:text-blue-900"
                  >
                    Scale this image
                  </button>
                  <label className="mt-3 block text-sm font-semibold text-slate-800">
                    Description
                    <textarea
                      value={photo.description}
                      onChange={(event) =>
                        setNewPhotos((current) =>
                          current.map((item) =>
                            item.id === photo.id
                              ? { ...item, description: event.target.value }
                              : item,
                          ),
                        )
                      }
                      rows={2}
                      className={fieldClassName}
                    />
                  </label>
                  <label className="mt-3 block text-sm font-semibold text-slate-800">
                    Report observation
                    <textarea
                      value={photo.observation}
                      onChange={(event) =>
                        setNewPhotos((current) =>
                          current.map((item) =>
                            item.id === photo.id
                              ? { ...item, observation: event.target.value }
                              : item,
                          ),
                        )
                      }
                      rows={3}
                      className={fieldClassName}
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      URL.revokeObjectURL(photo.previewUrl);
                      previewUrls.current.delete(photo.previewUrl);
                      setNewPhotos((current) =>
                        current.filter((item) => item.id !== photo.id),
                      );
                    }}
                    className="mt-3 text-sm font-semibold text-red-700"
                  >
                    Remove picture
                  </button>
                </article>
              ))}
            </div>
          </section>

          <details
            hidden={activeEditSection !== 1}
            className="mt-6 border-t border-blue-200 pt-5"
          >
            <summary className="cursor-pointer font-bold text-slate-950">
              Edit saved photo measurements
            </summary>
            <p className="mt-2 text-sm leading-6 text-slate-600">
              Open the measurement set linked to this project, adjust its
              calibration or measurement lines, and save the changes.
            </p>
            <div className="mt-4">
              <PhotoDimensioner ref={dimensionerRef} />
            </div>
          </details>

          <div className="mt-6 flex flex-wrap gap-3 border-t border-blue-200 pt-5">
            <button
              type="button"
              onClick={() => void saveProject()}
              disabled={isSaving}
              className="min-h-11 rounded-full bg-emerald-700 px-6 text-sm font-semibold text-white hover:bg-emerald-800 disabled:cursor-wait disabled:opacity-60"
            >
              {isSaving ? "Regenerating report..." : "Save and regenerate PDF"}
            </button>
            <button
              type="button"
              onClick={() => {
                clearNewPhotos();
                setEditingProject(null);
              }}
              disabled={isSaving}
              className="min-h-11 rounded-full border border-slate-300 px-6 text-sm font-semibold text-slate-700 hover:bg-white"
            >
              Cancel
            </button>
          </div>
        </div>
      ) : null}
    </section>
  );
}
