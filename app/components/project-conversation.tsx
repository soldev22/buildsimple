"use client";

import Image from "next/image";
import Link from "next/link";
import { signIn as authSignIn, signOut as authSignOut } from "next-auth/react";
import type { CostEstimate } from "@/lib/cost-estimate";
import {
  ChangeEvent,
  DragEvent,
  FormEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import type { PhotoDimensionerHandle } from "./photo-dimensioner";
import EmbeddedPhotoDimensioner from "./embedded-photo-dimensioner";
import ProjectSpacesEditor, {
  draftsToSpaces,
  newSpaceDraft,
  parseManualFloorAreaDraft,
  type SpaceDraft,
} from "./project-spaces-editor";
import { resolveProjectFloorAreaM2 } from "@/lib/project-spaces";

type ProjectStep = {
  key:
    | "projectType"
    | "budget"
    | "timeline"
    | "propertyAge"
    | "buildType"
    | "location"
    | "requirements"
    | "contact"
    | "phone"
    | "addressLine"
    | "townOrCity"
    | "postcode";
  label: string;
  question: string;
  placeholder?: string;
  options?: string[];
  multiline?: boolean;
  maxLength?: number;
};

const projectSteps: ProjectStep[] = [
  {
    key: "contact",
    label: "Applicant",
    question: "What name should appear on the project report?",
    placeholder: "Your name",
  },
  {
    key: "addressLine",
    label: "Applicant address",
    question: "What is the first line of your address?",
    placeholder: "House number and street",
  },
  {
    key: "townOrCity",
    label: "Applicant address",
    question: "What is your town or city?",
    placeholder: "Town or city",
  },
  {
    key: "postcode",
    label: "Applicant address",
    question: "What is your postcode?",
    placeholder: "Postcode",
  },
  {
    key: "projectType",
    label: "Project type",
    question: "What type of project are you planning?",
    options: [
      "New home",
      "Extension",
      "Garage conversion",
      "Renovation",
      "Commercial space",
      "Miscellaneous work",
      "Something else",
    ],
  },
  {
    key: "budget",
    label: "Budget",
    question: "What budget range are you working with?",
    options: [
      "Under £50k",
      "£50k–£150k",
      "£150k–£500k",
      "Over £500k",
      "Not sure yet",
    ],
  },
  {
    key: "timeline",
    label: "Timeline",
    question: "When would you ideally like the project to begin?",
    options: [
      "As soon as possible",
      "Within 3 months",
      "3–6 months",
      "6–12 months",
      "Just exploring",
    ],
  },
  {
    key: "propertyAge",
    label: "Property age",
    question: "Approximately when was the property built?",
    options: [
      "Before 1900",
      "1900–1918",
      "1919–1944",
      "1945–1964",
      "1965–1980",
      "1981–2000",
      "After 2000",
      "Not sure",
    ],
  },
  {
    key: "buildType",
    label: "Construction",
    question: "What is the home mainly built from?",
    options: [
      "Stone",
      "Solid brick",
      "Cavity brick or block",
      "Timber frame",
      "Concrete or factory-made panels",
      "Mixed or other",
      "Not sure",
    ],
  },
  {
    key: "location",
    label: "Location",
    question: "Confirm the address where the project will take place",
    placeholder: "Full project address",
  },
  {
    key: "phone",
    label: "Applicant phone",
    question: "What phone number should appear on the project report?",
    placeholder: "Phone number",
  },
  {
    key: "requirements",
    label: "Requirements",
    question:
      "Tell us a little more about your plans, priorities, and must-haves.",
    placeholder: "Describe the space, style, or result you have in mind...",
    multiline: true,
    maxLength: 4_000,
  },
];

type ProjectAnswers = Partial<
  Record<ProjectStep["key"], string>
>;

type ProjectAssessment = {
  summary: string;
  feasibility: string;
  risks: string[];
  recommendations: string[];
  questions: string[];
  estimate: CostEstimate | null;
};

type FollowUpAnswer = {
  question: string;
  answer: string;
};

type ProjectPhoto = {
  id: string;
  file: File;
  previewUrl: string;
  description: string;
};

type UploadedPhoto = {
  blobName: string;
  originalName: string;
  contentType: string;
  description: string;
};

type CloudSession = {
  email: string;
  role: "builder" | "client" | "platformAdministrator";
};

const maximumPhotoSize = 5 * 1024 * 1024;
const supportedPhotoTypes = new Set([
  "image/heic",
  "image/heif",
  "image/jpeg",
  "image/png",
  "image/webp",
]);

export default function ProjectConversation() {
  const [session, setSession] = useState<CloudSession | null>(null);
  const [isSessionLoading, setIsSessionLoading] = useState(true);
  const [authError, setAuthError] = useState("");
  const [currentStep, setCurrentStep] = useState(0);
  const [currentAnswer, setCurrentAnswer] = useState("");
  const [answers, setAnswers] = useState<ProjectAnswers>({});
  const [assessment, setAssessment] = useState<ProjectAssessment | null>(null);
  const [assessmentError, setAssessmentError] = useState("");
  const [isAssessing, setIsAssessing] = useState(false);
  const [reviewElapsedSeconds, setReviewElapsedSeconds] = useState(0);
  const [assessmentRound, setAssessmentRound] = useState(0);
  const [followUpAnswers, setFollowUpAnswers] = useState<FollowUpAnswer[]>([]);
  const [currentFollowUpAnswers, setCurrentFollowUpAnswers] = useState<
    Record<string, string>
  >({});
  const [additionalInformation, setAdditionalInformation] = useState("");
  // A fixed id keeps prerendering deterministic; later drafts use random ids.
  const [spaceDrafts, setSpaceDrafts] = useState<SpaceDraft[]>(() => [
    newSpaceDraft("", "initial-space"),
  ]);
  const [manualFloorArea, setManualFloorArea] = useState("");
  const [spacesStatus, setSpacesStatus] = useState<"pending" | "done">(
    "pending",
  );
  const [spacesError, setSpacesError] = useState("");
  const [isConfirmed, setIsConfirmed] = useState(false);
  const [includeCostEstimate, setIncludeCostEstimate] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [sendError, setSendError] = useState("");
  const [isSent, setIsSent] = useState(false);
  const [photos, setPhotos] = useState<ProjectPhoto[]>([]);
  const [photoError, setPhotoError] = useState("");
  const [imageDecision, setImageDecision] = useState<
    "pending" | "none" | "included"
  >("pending");
  const [isDraggingPhotos, setIsDraggingPhotos] = useState(false);
  const [measurementSaveError, setMeasurementSaveError] = useState("");
  const [scalingPhotoName, setScalingPhotoName] = useState<string | null>(null);
  const [measurementEvidence, setMeasurementEvidence] = useState<
    {
      originalName: string;
      hasReference: boolean;
      referenceMm: number | null;
      measurementCount: number;
    }[]
  >([]);
  const [acceptedScaledPhotoNames, setAcceptedScaledPhotoNames] = useState<
    string[]
  >([]);
  const dimensionerRefs = useRef(
    new Map<string, PhotoDimensionerHandle>(),
  );
  const updateMeasurementEvidence = useCallback(
    (
      originalName: string,
      evidence: {
        originalName: string;
        hasReference: boolean;
        referenceMm: number | null;
        measurementCount: number;
      }[],
    ) => {
      setMeasurementEvidence((current) => {
        const next = [
          ...current.filter((item) => item.originalName !== originalName),
          ...evidence,
        ];
        return JSON.stringify(next) === JSON.stringify(current)
          ? current
          : next;
      });
    },
    [],
  );

  const isComplete = currentStep === projectSteps.length;
  const activeStep = projectSteps[currentStep];
  useEffect(() => {
    async function loadSession() {
      try {
        const response = await fetch("/api/dimension-auth/session");
        const result = (await response.json()) as {
          session?: CloudSession | null;
          error?: string;
        };
        if (!response.ok) {
          throw new Error(result.error ?? "Your secure session could not be loaded.");
        }
        setSession(result.session ?? null);
      } catch (error) {
        setAuthError(
          error instanceof Error
            ? error.message
            : "Your secure session could not be loaded.",
        );
      } finally {
        setIsSessionLoading(false);
      }
    }

    void loadSession();
  }, []);

  useEffect(() => {
    if (!isAssessing) {
      return;
    }
    const timer = window.setInterval(() => {
      setReviewElapsedSeconds((seconds) => seconds + 1);
    }, 1_000);
    return () => window.clearInterval(timer);
  }, [isAssessing]);

  async function beginAuthentication() {
    setAuthError("");
    try {
      await authSignIn(
        "microsoft-entra-id",
        {
          redirectTo: "/plan-project",
        },
        {
          prompt: "login",
        },
      );
    } catch (error) {
      setAuthError(
        error instanceof Error
          ? error.message
          : "Secure sign-in could not be started.",
      );
    }
  }

  async function signOut() {
    await authSignOut({ redirectTo: "/plan-project" });
  }

  function submitAnswer(answer: string) {
    const trimmedAnswer = answer.trim();

    if (!activeStep || !trimmedAnswer) {
      return;
    }

    setAnswers((currentAnswers) => ({
      ...currentAnswers,
      [activeStep.key]: trimmedAnswer,
    }));
    const nextStep = currentStep + 1;
    setCurrentAnswer(
      nextStep < projectSteps.length
        ? projectSteps[nextStep].key === "location"
          ? [answers.addressLine, answers.townOrCity, answers.postcode]
              .filter(Boolean)
              .join(", ")
          : (answers[projectSteps[nextStep].key] ?? "")
        : "",
    );
    setCurrentStep(nextStep);

  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    submitAnswer(currentAnswer);
  }

  function goBack() {
    if (currentStep === 0) {
      return;
    }
    const previousIndex = isComplete
      ? projectSteps.length - 1
      : currentStep - 1;
    const previousStep = projectSteps[previousIndex];
    setCurrentAnswer(answers[previousStep.key] ?? "");
    setCurrentStep(previousIndex);
    if (isComplete) {
      setAssessment(null);
      setAssessmentError("");
      setAssessmentRound(0);
      setFollowUpAnswers([]);
      setCurrentFollowUpAnswers({});
      setImageDecision("pending");
      setSpacesStatus("pending");
    }
  }

  function restartConversation() {
    setAnswers({});
    setCurrentAnswer("");
    setAssessment(null);
    setAssessmentError("");
    setAssessmentRound(0);
    setFollowUpAnswers([]);
    setCurrentFollowUpAnswers({});
    setAdditionalInformation("");
    setSpaceDrafts([newSpaceDraft()]);
    setManualFloorArea("");
    setSpacesStatus("pending");
    setSpacesError("");
    setIsConfirmed(false);
    setIncludeCostEstimate(false);
    setSendError("");
    setIsSent(false);
    photos.forEach((photo) => URL.revokeObjectURL(photo.previewUrl));
    setPhotos([]);
    setPhotoError("");
    setImageDecision("pending");
    setIsDraggingPhotos(false);
    setMeasurementSaveError("");
    setMeasurementEvidence([]);
    setAcceptedScaledPhotoNames([]);
    setScalingPhotoName(null);
    setCurrentStep(0);
  }

  async function requestAssessment(newAnswers: FollowUpAnswer[] = []) {
    setAssessmentError("");
    setReviewElapsedSeconds(0);
    setIsAssessing(true);
    const nextRound = assessmentRound + 1;
    const combinedFollowUpAnswers = [...followUpAnswers, ...newAnswers];

    try {
      const response = await fetch("/api/project-assessment", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          brief: {
            projectType: answers.projectType,
            budget: answers.budget,
            timeline: answers.timeline,
            propertyAge: answers.propertyAge,
            buildType: answers.buildType,
            location: answers.location,
            requirements: answers.requirements,
          },
          round: nextRound,
          followUpAnswers: combinedFollowUpAnswers,
        }),
      });
      const result = (await response.json()) as {
        assessment?: ProjectAssessment;
        error?: string;
      };

      if (!response.ok || !result.assessment) {
        throw new Error(result.error ?? "The assessment could not be completed.");
      }

      setAssessment(result.assessment);
      setAssessmentRound(nextRound);
      setFollowUpAnswers(combinedFollowUpAnswers);
      setCurrentFollowUpAnswers({});
    } catch (error) {
      setAssessmentError(
        error instanceof Error
          ? error.message
          : "The assessment could not be completed.",
      );
    } finally {
      setIsAssessing(false);
    }
  }

  function submitFollowUpAnswers(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!assessment) {
      return;
    }

    const newAnswers = assessment.questions.map((question) => ({
      question,
      answer: currentFollowUpAnswers[question]?.trim() ?? "",
    }));

    if (newAnswers.some(({ answer }) => !answer)) {
      setAssessmentError("Please answer every follow-up question.");
      return;
    }

    void requestAssessment(newAnswers);
  }

  function addPhotoFiles(selected: File[]) {
    const accepted: ProjectPhoto[] = [];
    const rejected: string[] = [];

    for (const file of selected) {
      if (!supportedPhotoTypes.has(file.type)) {
        rejected.push(`${file.name} is not a supported photo format.`);
        continue;
      }
      if (file.size > maximumPhotoSize) {
        rejected.push(`${file.name} is larger than 5 MB.`);
        continue;
      }
      accepted.push({
        id: crypto.randomUUID(),
        file,
        previewUrl: URL.createObjectURL(file),
        description: "",
      });
    }

    setPhotos((current) => [...current, ...accepted]);
    setPhotoError(rejected.join(" "));
    if (accepted.length > 0) {
      setImageDecision("pending");
    }
  }

  function addPhotos(event: ChangeEvent<HTMLInputElement>) {
    addPhotoFiles(Array.from(event.target.files ?? []));
    event.target.value = "";
  }

  function dropPhotos(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setIsDraggingPhotos(false);
    addPhotoFiles(Array.from(event.dataTransfer.files));
  }

  function removePhoto(id: string) {
    const photo = photos.find((item) => item.id === id);
    if (photo) {
      URL.revokeObjectURL(photo.previewUrl);
    }
    const remaining = photos.filter((item) => item.id !== id);
    setPhotos(remaining);
    if (remaining.length === 0) {
      setImageDecision("pending");
    }
  }

  function chooseNoProjectImages() {
    photos.forEach((photo) => URL.revokeObjectURL(photo.previewUrl));
    setPhotos([]);
    setPhotoError("");
    setMeasurementEvidence([]);
    setAcceptedScaledPhotoNames([]);
    setScalingPhotoName(null);
    setImageDecision("none");
  }

  function includeProjectImages() {
    if (photos.length === 0) {
      setPhotoError("Add at least one image or choose No project images.");
      return;
    }
    if (photos.some((photo) => !photo.description.trim())) {
      setPhotoError("Add a short description for every project image.");
      return;
    }
    const unscaledPhoto = photos.find(
      (photo) =>
        !measurementEvidence.some(
          (evidence) =>
            evidence.originalName === photo.file.name &&
            evidence.hasReference &&
            evidence.referenceMm &&
            evidence.measurementCount > 0 &&
            acceptedScaledPhotoNames.includes(photo.file.name),
        ),
    );
    if (unscaledPhoto) {
      setPhotoError(
        `Add and accept a known reference dimension and at least one measurement for "${unscaledPhoto.file.name}" before continuing.`,
      );
      setScalingPhotoName(unscaledPhoto.file.name);
      return;
    }
    setPhotoError("");
    setImageDecision("included");
  }

  function continueFromSpaces(skip = false) {
    const manualArea = parseManualFloorAreaDraft(manualFloorArea);
    if (manualArea.error) {
      setSpacesError(manualArea.error);
      return;
    }
    if (skip) {
      setSpaceDrafts([]);
      setSpacesError("");
      setSpacesStatus("done");
      return;
    }
    const { spaces, error } = draftsToSpaces(spaceDrafts);
    if (error) {
      setSpacesError(error);
      return;
    }
    if (spaces.length === 0 && manualArea.value === null) {
      setSpacesError(
        "Add at least one space or a total floor area, or choose to skip measurements for now.",
      );
      return;
    }
    setSpacesError("");
    setSpacesStatus("done");
  }

  function projectSpacesPanel() {
    return (
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
        <p className="text-xs font-bold uppercase tracking-[0.16em] text-blue-700">
          Measurements and fixtures
        </p>
        <h4 className="mt-2 text-xl font-bold text-slate-950">
          Tell us the size of each space
        </h4>
        <p className="mt-2 text-sm leading-6 text-slate-600">
          Enter length × width × height for every room or area in the
          project, plus the sockets, lights, switches and other fixtures you
          need. BuildSimple uses these to calculate floor and wall areas and
          produce a more accurate estimate.
        </p>
        <div className="mt-4">
          <ProjectSpacesEditor
            value={spaceDrafts}
            onChange={(drafts) => {
              setSpaceDrafts(drafts);
              setSpacesError("");
            }}
            manualFloorArea={manualFloorArea}
            onManualFloorAreaChange={(value) => {
              setManualFloorArea(value);
              setSpacesError("");
            }}
          />
        </div>
        {spacesError ? (
          <p
            className="mt-4 rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700"
            role="alert"
          >
            {spacesError}
          </p>
        ) : null}
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => continueFromSpaces()}
            className="inline-flex min-h-11 items-center justify-center rounded-full bg-blue-700 px-5 text-sm font-semibold text-white transition hover:bg-blue-800"
          >
            Save measurements and continue
          </button>
          <button
            type="button"
            onClick={() => continueFromSpaces(true)}
            className="text-sm font-semibold text-slate-600 hover:text-slate-900"
          >
            Skip for now (no cost estimate)
          </button>
        </div>
      </section>
    );
  }

  function projectImagePanel() {
    return (
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-blue-700">
            Required decision
          </p>
          <h4 className="mt-2 text-xl font-bold text-slate-950">
            Add project images
          </h4>
          <p className="mt-2 text-sm leading-6 text-slate-600">
            Add useful pictures of the property, room, site, or issue. If you
            do not have any images, mark the project as having none before
            continuing to the final assessment.
          </p>
          <div className="mt-4 flex aspect-video items-center justify-center rounded-2xl border-2 border-dashed border-blue-200 bg-blue-50 text-center">
            <div className="px-6">
              <span className="mx-auto flex size-12 items-center justify-center rounded-full bg-blue-700 text-lg text-white">
                ▶
              </span>
              <p className="mt-3 font-semibold text-blue-950">
                Photo guidance video
              </p>
              <p className="mt-1 text-sm text-blue-800">
                Video coming soon: how to take clear, useful project pictures.
              </p>
            </div>
          </div>
          <div className="mt-4 rounded-2xl bg-slate-50 p-4 text-sm leading-6 text-slate-700">
            <p className="font-semibold text-slate-950">For every image:</p>
            <ol className="mt-2 list-decimal space-y-1 pl-5">
              <li>Add a short description of what the image shows.</li>
              <li>Select <strong>Scale this image</strong>.</li>
              <li>Draw a yellow reference line over an item with a known size.</li>
              <li>Draw at least one blue measurement line, then accept the image.</li>
            </ol>
          </div>
        </div>

        <div
          onDragEnter={(event) => {
            event.preventDefault();
            setIsDraggingPhotos(true);
          }}
          onDragOver={(event) => {
            event.preventDefault();
            event.dataTransfer.dropEffect = "copy";
            setIsDraggingPhotos(true);
          }}
          onDragLeave={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget as Node)) {
              setIsDraggingPhotos(false);
            }
          }}
          onDrop={dropPhotos}
          className={`mt-5 rounded-2xl border-2 border-dashed p-6 text-center transition sm:p-8 ${
            isDraggingPhotos
              ? "border-blue-600 bg-blue-50"
              : "border-slate-300 bg-slate-50"
          }`}
        >
          <span className="mx-auto flex size-11 items-center justify-center rounded-full bg-blue-100 text-xl text-blue-700">
            +
          </span>
          <p className="mt-3 font-semibold text-slate-900">
            Drag and drop images here
          </p>
          <p className="mt-1 text-sm text-slate-500">
            JPEG, PNG, WebP, HEIC, or HEIF, up to 5 MB each
          </p>
          <label className="mt-4 inline-flex min-h-11 cursor-pointer items-center justify-center rounded-xl bg-blue-700 px-5 text-sm font-semibold text-white transition hover:bg-blue-800">
            Choose images
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
              multiple
              onChange={addPhotos}
              className="sr-only"
            />
          </label>
        </div>

        {photos.length > 0 ? (
          <div className="mt-5 space-y-4">
            {photos.map((photo, index) => {
              const scaledEvidence = measurementEvidence.find(
                (evidence) =>
                  evidence.originalName === photo.file.name &&
                  evidence.hasReference &&
                  evidence.referenceMm &&
                  acceptedScaledPhotoNames.includes(photo.file.name),
              );
              return (
              <div
                key={photo.id}
                className={`rounded-2xl border-2 p-3 sm:p-4 ${
                  scaledEvidence
                    ? "border-emerald-300 bg-emerald-50"
                    : "border-slate-200 bg-slate-50"
                }`}
              >
                <div className="flex gap-3">
                  <Image
                    src={photo.previewUrl}
                    alt=""
                    width={96}
                    height={96}
                    unoptimized
                    className="size-20 shrink-0 rounded-xl object-cover sm:size-24"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-slate-900">
                      Image {index + 1}: {photo.file.name}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      {(photo.file.size / 1024 / 1024).toFixed(1)} MB
                    </p>
                    <button
                      type="button"
                      onClick={() => removePhoto(photo.id)}
                      className="mt-2 text-xs font-semibold text-red-700 hover:text-red-800"
                    >
                      Remove image
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setScalingPhotoName(photo.file.name);
                      }}
                      className="ml-3 mt-2 text-xs font-semibold text-blue-700 underline decoration-blue-300 underline-offset-4 hover:text-blue-900"
                    >
                      {scaledEvidence
                        ? "Edit accepted scale"
                        : "Scale this image"}
                    </button>
                    {scaledEvidence ? (
                      <span className="ml-3 inline-flex rounded-full bg-emerald-100 px-2 py-1 text-xs font-bold text-emerald-800">
                        Scale accepted
                      </span>
                    ) : null}
                  </div>
                </div>
                <label className="mt-3 block text-sm font-medium text-slate-800">
                  What does this image show?
                  <textarea
                    value={photo.description}
                    onChange={(event) =>
                      setPhotos((current) =>
                        current.map((item) =>
                          item.id === photo.id
                            ? { ...item, description: event.target.value }
                            : item,
                        ),
                      )
                    }
                    rows={3}
                    maxLength={2_000}
                    required
                    placeholder="Describe the area, condition, or detail that should be reviewed."
                    className="mt-2 w-full resize-y rounded-xl border border-slate-300 bg-white px-3 py-2.5 font-normal leading-6 text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                  />
                </label>
              </div>
              );
            })}
          </div>
        ) : null}

        {photos.length > 0 ? (
          <div
            className={
              scalingPhotoName
                ? "fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-3 backdrop-blur-sm sm:p-6"
                : "hidden"
            }
            role={scalingPhotoName ? "dialog" : undefined}
            aria-modal={scalingPhotoName ? "true" : undefined}
            aria-label="Scale project image"
          >
            <div className="flex max-h-[94vh] w-full max-w-6xl flex-col overflow-hidden rounded-3xl bg-slate-50 shadow-2xl">
              <div className="flex items-start justify-between gap-4 border-b border-slate-200 bg-white px-4 py-4 sm:px-6">
                <div>
                  <p className="text-xs font-bold uppercase tracking-[0.16em] text-blue-700">
                    Required image scale
                  </p>
                  <h5 className="mt-1 text-lg font-bold text-slate-950">
                    {scalingPhotoName}
                  </h5>
                  <p className="mt-1 text-sm text-slate-600">
                    Draw a reference line over a feature with a known
                    real-world size, enter its dimension, and finish scaling
                    the image.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setScalingPhotoName(null)}
                  className="inline-flex min-h-10 shrink-0 items-center rounded-full border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Close
                </button>
              </div>
              <div className="overflow-y-auto p-4 sm:p-6">
                {photos.map((photo) => (
                  <div
                    key={photo.id}
                    className={
                      scalingPhotoName === photo.file.name ? "" : "hidden"
                    }
                  >
                    <EmbeddedPhotoDimensioner
                      ref={(handle) => {
                        if (handle) {
                          dimensionerRefs.current.set(photo.file.name, handle);
                        } else {
                          dimensionerRefs.current.delete(photo.file.name);
                        }
                      }}
                      file={photo.file}
                      photoName={photo.file.name}
                      onEvidenceChange={updateMeasurementEvidence}
                    />
                  </div>
                ))}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-white px-4 py-4 sm:px-6">
                <p className="text-sm text-slate-600">
                  {measurementEvidence.some(
                    (evidence) =>
                      evidence.originalName === scalingPhotoName &&
                      evidence.hasReference &&
                      evidence.referenceMm &&
                      evidence.measurementCount > 0,
                  )
                    ? "This image has a valid scale and measurement and is ready to accept."
                    : "Draw a reference line, enter its known dimension, and add at least one measurement."}
                </p>
                <button
                  type="button"
                  disabled={
                    !measurementEvidence.some(
                      (evidence) =>
                        evidence.originalName === scalingPhotoName &&
                        evidence.hasReference &&
                        evidence.referenceMm &&
                        evidence.measurementCount > 0,
                    )
                  }
                  onClick={() => {
                    if (scalingPhotoName) {
                      setAcceptedScaledPhotoNames((current) =>
                        current.includes(scalingPhotoName)
                          ? current
                          : [...current, scalingPhotoName],
                      );
                    }
                    setScalingPhotoName(null);
                  }}
                  className="min-h-11 rounded-full bg-emerald-700 px-5 text-sm font-semibold text-white transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:bg-slate-300"
                >
                  Accept image scale
                </button>
              </div>
            </div>
          </div>
        ) : null}

        {photoError ? (
          <p className="mt-4 text-sm font-medium text-red-700" role="alert">
            {photoError}
          </p>
        ) : null}

        <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:justify-between">
          <button
            type="button"
            onClick={chooseNoProjectImages}
            className="min-h-11 rounded-xl border border-slate-300 px-5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
          >
            No project images
          </button>
          <button
            type="button"
            onClick={includeProjectImages}
            disabled={photos.length === 0}
            className="min-h-11 rounded-xl bg-blue-700 px-6 text-sm font-semibold text-white transition hover:bg-blue-800 disabled:cursor-not-allowed disabled:bg-slate-300"
          >
            Include images and continue
          </button>
        </div>
      </section>
    );
  }

  async function uploadPhoto(photo: ProjectPhoto): Promise<UploadedPhoto> {
    const detailsResponse = await fetch("/api/photo-upload", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fileName: photo.file.name,
        contentType: photo.file.type,
        size: photo.file.size,
      }),
    });
    const details = (await detailsResponse.json()) as {
      blobName?: string;
      uploadUrl?: string;
      error?: string;
    };

    if (!detailsResponse.ok || !details.blobName || !details.uploadUrl) {
      throw new Error(details.error ?? `Could not prepare ${photo.file.name}.`);
    }

    const uploadResponse = await fetch(details.uploadUrl, {
      method: "PUT",
      headers: {
        "Content-Type": photo.file.type,
        "x-ms-blob-type": "BlockBlob",
      },
      body: photo.file,
    });
    if (!uploadResponse.ok) {
      throw new Error(`Could not upload ${photo.file.name}.`);
    }

    return {
      blobName: details.blobName,
      originalName: photo.file.name,
      contentType: photo.file.type,
      description: photo.description.trim(),
    };
  }

  async function sendEnquiry(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (
      !assessment ||
      assessment.questions.length > 0 ||
      imageDecision === "pending" ||
      !isConfirmed
    ) {
      return;
    }
    if (photos.some((photo) => !photo.description.trim())) {
      setPhotoError("Please describe what is shown in every uploaded photo.");
      return;
    }
    const { spaces: projectSpaces, error: spaceError } =
      draftsToSpaces(spaceDrafts);
    const manualArea = parseManualFloorAreaDraft(manualFloorArea);
    if (spaceError || manualArea.error) {
      setSpacesError(spaceError || manualArea.error);
      setSpacesStatus("pending");
      return;
    }
    if (includeCostEstimate && projectSpaces.length === 0) {
      setSpacesError(
        "A cost estimate needs the length, width and height of at least one space. Add your measurements, then continue.",
      );
      if (spaceDrafts.length === 0) {
        setSpaceDrafts([newSpaceDraft()]);
      }
      setSpacesStatus("pending");
      return;
    }
    if (includeCostEstimate) {
      if (
        photos.length === 0 ||
        measurementEvidence.length !== photos.length ||
        measurementEvidence.some(
          (photo) => !photo.hasReference || !photo.referenceMm,
        )
      ) {
        setPhotoError(
          "Add a short description, a known reference dimension, and at least one measurement for every project image.",
        );
        setImageDecision("pending");
        return;
      }
    }

    setSendError("");
    setPhotoError("");
    setIsSending(true);

    try {
      const uploadedPhotos: UploadedPhoto[] = [];
      for (let index = 0; index < photos.length; index += 3) {
        uploadedPhotos.push(
          ...(await Promise.all(
            photos.slice(index, index + 3).map(uploadPhoto),
          )),
        );
      }
      const response = await fetch("/api/project-enquiries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectType: answers.projectType,
          budget: answers.budget,
          timeline: answers.timeline,
          propertyAge: answers.propertyAge,
          buildType: answers.buildType,
          location: answers.location,
          requirements: answers.requirements,
          contact: answers.contact,
          phone: answers.phone,
          addressLine: answers.addressLine,
          townOrCity: answers.townOrCity,
          postcode: answers.postcode,
          projectSpaces,
          manualFloorAreaM2: manualArea.value,
          additionalInformation,
          followUpAnswers,
          assessment,
          includeCostEstimate,
          imageDecision,
          photos: uploadedPhotos,
          measurementEvidence,
          confirmed: true,
        }),
      });
      const result = (await response.json()) as {
        saved?: boolean;
        enquiryId?: string;
        error?: string;
      };

      if (!response.ok || !result.saved || !result.enquiryId) {
        throw new Error(result.error ?? "The enquiry could not be sent.");
      }

      try {
        for (const photo of photos) {
          await dimensionerRefs.current
            .get(photo.file.name)
            ?.saveToProject(result.enquiryId);
        }
      } catch (error) {
        setMeasurementSaveError(
          error instanceof Error
            ? `The project was saved, but its photo measurements were not: ${error.message}`
            : "The project was saved, but its photo measurements could not be saved.",
        );
      }
      setIsSent(true);
    } catch (error) {
      setSendError(
        error instanceof Error ? error.message : "The enquiry could not be sent.",
      );
    } finally {
      setIsSending(false);
    }
  }

  if (isSessionLoading) {
    return (
      <div className="rounded-3xl border border-blue-100 bg-white p-8 text-center shadow-xl shadow-blue-950/10">
        <p className="font-semibold text-blue-900">Checking your secure session...</p>
      </div>
    );
  }

  if (!session) {
    return (
      <div className="rounded-3xl border border-blue-100 bg-white p-8 text-center shadow-xl shadow-blue-950/10 sm:p-12">
        <span className="mx-auto flex size-12 items-center justify-center rounded-full bg-blue-100 text-sm font-bold text-blue-700">
          ID
        </span>
        <h3 className="mt-5 text-2xl font-semibold text-slate-950">
          Sign in to plan your project
        </h3>
        <p className="mx-auto mt-3 max-w-xl leading-7 text-slate-600">
          Microsoft Entra verifies your email with a one-time code so your
          project, photos, and measurements stay connected to your account.
        </p>
        <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
          <button
            type="button"
            onClick={() => void beginAuthentication()}
            className="min-h-12 rounded-full bg-blue-700 px-6 font-semibold text-white transition hover:bg-blue-800"
          >
            Sign in
          </button>
          <button
            type="button"
            onClick={() => void beginAuthentication()}
            className="min-h-12 rounded-full border border-blue-200 bg-white px-6 font-semibold text-blue-700 transition hover:bg-blue-50"
          >
            Create account
          </button>
        </div>
        <p className="mx-auto mt-3 max-w-lg text-sm leading-6 text-slate-500">
          New here? Select Create account, enter your email, then choose
          Microsoft&apos;s create-account option. Existing Microsoft sessions
          will not sign you in automatically.
        </p>
        {authError ? (
          <p className="mt-4 text-sm font-medium text-red-700" role="alert">
            {authError}
          </p>
        ) : null}
      </div>
    );
  }

  return (
    <>
      {isSending ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 px-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="report-generation-title"
        >
          <div className="w-full max-w-md rounded-3xl bg-white p-7 text-center shadow-2xl">
            <span
              aria-hidden="true"
              className="mx-auto block size-12 animate-spin rounded-full border-4 border-blue-100 border-t-blue-700"
            />
            <h2
              id="report-generation-title"
              className="mt-5 text-xl font-bold text-slate-950"
            >
              Preparing your project report
            </h2>
            <p className="mt-3 text-sm leading-6 text-slate-600">
              BuildSimple is reviewing the information, checking any images,
              preparing the requested estimate, and creating the PDF. This can
              take a few minutes. Please keep this page open.
            </p>
          </div>
        </div>
      ) : null}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-lg shadow-slate-950/5">
      <div className="flex flex-col gap-4 border-b border-slate-200 bg-white px-5 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-7">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-blue-700">
            {isComplete ? "Project assessment" : "New project"}
          </p>
          <div className="mt-1 flex items-center gap-2">
            <p className="font-semibold text-slate-950">
              {isComplete
                ? "Review and complete your project"
                : `Step ${currentStep + 1} of ${projectSteps.length}`}
            </p>
            <div className="group relative">
              <button
                type="button"
                aria-label="How to describe your project"
                aria-describedby="project-description-tip"
                className="flex size-6 items-center justify-center rounded-full border border-slate-300 text-xs font-bold text-slate-600 transition hover:border-blue-500 hover:text-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-200"
              >
                i
              </button>
              <div
                id="project-description-tip"
                role="tooltip"
                className="invisible absolute left-0 top-full z-20 mt-3 w-72 rounded-xl bg-slate-950 p-4 text-sm font-normal leading-6 text-white opacity-0 shadow-xl transition-opacity group-hover:visible group-hover:opacity-100 group-focus-within:visible group-focus-within:opacity-100"
              >
                Add clear information about your goals, location, timing, and
                how you want the finished space to work.
              </div>
            </div>
          </div>
        </div>
        <div className="text-sm sm:text-right">
          <p className="font-medium text-slate-700">{session.email}</p>
          <button
            type="button"
            onClick={() => void signOut()}
            className="mt-1 font-semibold text-blue-700 hover:text-blue-900"
          >
            Sign out
          </button>
        </div>
      </div>

      {!isComplete ? (
        <div className="h-1 bg-slate-100">
          <div
            className="h-full bg-blue-600 transition-[width] duration-300"
            style={{
              width: `${((currentStep + 1) / projectSteps.length) * 100}%`,
            }}
          />
        </div>
      ) : null}

      <div
        className="bg-white px-5 py-7 sm:px-8 sm:py-10"
        aria-live="polite"
      >
        <div className="mx-auto max-w-3xl space-y-6">
          {!isComplete && activeStep ? (
            <div>
              <p className="text-sm font-semibold text-blue-700">
                {activeStep.label}
              </p>
              <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">
                {activeStep.question}
              </h1>

              {activeStep.options ? (
                <div className="mt-6 grid gap-3 sm:grid-cols-2">
                  {activeStep.options.map((option) => (
                    <button
                      key={option}
                      type="button"
                      onClick={() => submitAnswer(option)}
                      className="min-h-14 rounded-xl border border-slate-300 bg-white px-4 py-3 text-left font-semibold text-slate-800 transition hover:border-blue-500 hover:bg-blue-50 hover:text-blue-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
                    >
                      {option}
                    </button>
                  ))}
                </div>
              ) : (
                <form onSubmit={handleSubmit} className="mt-6">
                  <label htmlFor={`answer-${activeStep.key}`} className="sr-only">
                    {activeStep.question}
                  </label>
                  {activeStep.multiline ? (
                    <textarea
                      id={`answer-${activeStep.key}`}
                      value={currentAnswer}
                      onChange={(event) => setCurrentAnswer(event.target.value)}
                      onKeyDown={(event) => {
                        if (
                          event.key === "Enter" &&
                          !event.shiftKey &&
                          currentAnswer.trim()
                        ) {
                          event.preventDefault();
                          submitAnswer(currentAnswer);
                        }
                      }}
                      placeholder={activeStep.placeholder}
                      rows={4}
                      maxLength={activeStep.maxLength ?? 2_000}
                      required
                      autoFocus
                      className="w-full resize-none rounded-xl border border-slate-300 bg-white px-4 py-3 text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
                    />
                  ) : (
                    <input
                      id={`answer-${activeStep.key}`}
                      value={currentAnswer}
                      onChange={(event) => setCurrentAnswer(event.target.value)}
                      placeholder={activeStep.placeholder}
                      maxLength={activeStep.maxLength ?? 2_000}
                      required
                      autoFocus
                      className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
                    />
                  )}
                  {activeStep.multiline ? (
                    <p className="mt-2 text-right text-xs text-slate-500">
                      {currentAnswer.length.toLocaleString()} /{" "}
                      {(activeStep.maxLength ?? 2_000).toLocaleString()} characters
                    </p>
                  ) : null}
                  <div className="mt-5 flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
                    {currentStep > 0 ? (
                      <button
                        type="button"
                        onClick={goBack}
                        className="min-h-11 rounded-xl border border-slate-300 px-5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
                      >
                        Back
                      </button>
                    ) : (
                      <span />
                    )}
                    <button
                      type="submit"
                      disabled={!currentAnswer.trim()}
                      className="min-h-11 rounded-xl bg-blue-700 px-6 text-sm font-semibold text-white transition hover:bg-blue-800 disabled:cursor-not-allowed disabled:bg-slate-300"
                    >
                      Continue
                    </button>
                  </div>
                </form>
              )}
              {activeStep.options && currentStep > 0 ? (
                <button
                  type="button"
                  onClick={goBack}
                  className="mt-5 min-h-11 rounded-xl border border-slate-300 px-5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
                >
                  Back
                </button>
              ) : null}
            </div>
          ) : (
            <div className="space-y-5">
              {!isSent ? (
                <button
                  type="button"
                  onClick={goBack}
                  disabled={isAssessing || isSending}
                  className="rounded-full border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-wait disabled:opacity-50"
                >
                  Back to project questions
                </button>
              ) : null}
              {!assessment ? (
                <div className="rounded-2xl border border-blue-200 bg-blue-50 p-5">
                  <h3 className="font-semibold text-blue-950">
                    {isAssessing
                      ? "BuildSimple is reviewing your project"
                      : "Your project details are ready"}
                  </h3>
                  <p className="mt-2 text-sm leading-6 text-blue-900">
                    {isAssessing
                      ? "We are preparing clear guidance and checking whether any simple follow-up questions are needed."
                      : "Check your answers, then request the assessment when you are ready. Applicant contact details are kept separate from the project review."}
                  </p>
                  {isAssessing ? (
                    <div
                      className="mt-5 flex items-center gap-3 rounded-xl bg-white px-4 py-3 text-blue-900"
                      role="status"
                    >
                      <span
                        aria-hidden="true"
                        className="size-5 shrink-0 animate-spin rounded-full border-2 border-blue-200 border-t-blue-700"
                      />
                      <div>
                        <p className="text-sm font-semibold">
                          Reviewing your project and looking for additional
                          information to help the assessment...
                        </p>
                        <p className="mt-1 text-xs text-blue-700">
                          Elapsed time:{" "}
                          {Math.floor(reviewElapsedSeconds / 60)}:
                          {String(reviewElapsedSeconds % 60).padStart(2, "0")}
                        </p>
                      </div>
                    </div>
                  ) : null}
                  {!isAssessing && !assessmentError ? (
                    <button
                      type="button"
                      onClick={() => void requestAssessment()}
                      className="mt-5 inline-flex min-h-11 items-center justify-center rounded-full bg-blue-700 px-5 text-sm font-semibold text-white transition hover:bg-blue-800"
                    >
                      Request project assessment
                    </button>
                  ) : null}
                  {assessmentError ? (
                    <div className="mt-4">
                      <p
                        className="text-sm font-medium text-red-700"
                        role="alert"
                      >
                        {assessmentError}
                      </p>
                      <button
                        type="button"
                        onClick={() => void requestAssessment()}
                        className="mt-3 rounded-full bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-800"
                      >
                        Try the review again
                      </button>
                    </div>
                  ) : null}
                </div>
              ) : (
                <div className="space-y-5 rounded-2xl border border-blue-200 bg-white p-5 shadow-sm">
                  {assessment.questions.length > 0 ? (
                    <form
                      onSubmit={submitFollowUpAnswers}
                      className="rounded-2xl bg-blue-50 p-5"
                    >
                      <h4 className="font-semibold text-blue-950">
                        We need a little more information
                      </h4>
                      <p className="mt-1 text-sm leading-6 text-blue-900">
                        After reviewing your project, we have a few more
                        questions to help us understand your plans clearly.
                      </p>
                      <div className="mt-4 space-y-4">
                        {assessment.questions.map((question, index) => (
                          <label
                            key={question}
                            className="block text-sm font-medium text-slate-800"
                          >
                            <span>
                              {index + 1}. {question}
                            </span>
                            <textarea
                              value={currentFollowUpAnswers[question] ?? ""}
                              onChange={(event) =>
                                setCurrentFollowUpAnswers((current) => ({
                                  ...current,
                                  [question]: event.target.value,
                                }))
                              }
                              rows={3}
                              maxLength={4_000}
                              required
                              className="mt-2 w-full resize-y rounded-xl border border-blue-200 bg-white px-4 py-3 font-normal text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                              placeholder="Add your answer"
                            />
                          </label>
                        ))}
                      </div>
                      <button
                        type="submit"
                        disabled={isAssessing}
                        className="mt-5 inline-flex min-h-11 items-center justify-center rounded-full bg-blue-700 px-5 text-sm font-semibold text-white transition hover:bg-blue-800 disabled:cursor-wait disabled:bg-blue-400"
                      >
                        {isAssessing
                          ? "Refining your assessment..."
                          : "Continue"}
                      </button>
                      {assessmentError ? (
                        <p
                          className="mt-3 text-sm font-medium text-red-700"
                          role="alert"
                        >
                          {assessmentError}
                        </p>
                      ) : null}
                    </form>
                  ) : spacesStatus === "pending" ? (
                    projectSpacesPanel()
                  ) : imageDecision === "pending" ? (
                    projectImagePanel()
                  ) : (
                    <>
                      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-4 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                          <p className="text-sm font-semibold text-slate-900">
                            {(() => {
                              const { spaces } = draftsToSpaces(spaceDrafts);
                              const manual =
                                parseManualFloorAreaDraft(manualFloorArea).value;
                              const total = resolveProjectFloorAreaM2(
                                manual,
                                spaces,
                              );
                              const spaceLabel =
                                spaces.length === 0
                                  ? "No space measurements"
                                  : `${spaces.length} ${
                                      spaces.length === 1 ? "space" : "spaces"
                                    } measured`;
                              return total === null
                                ? spaceLabel
                                : `${spaceLabel} • ${total.toLocaleString("en-GB", {
                                    maximumFractionDigits: 2,
                                  })} m² total floor area${
                                    manual !== null ? " (entered manually)" : ""
                                  }`;
                            })()}
                          </p>
                          <p className="mt-1 text-xs text-slate-500">
                            Measurements are required for a cost estimate.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            if (spaceDrafts.length === 0) {
                              setSpaceDrafts([newSpaceDraft()]);
                            }
                            setSpacesStatus("pending");
                          }}
                          className="text-left text-sm font-semibold text-blue-700 hover:text-blue-900 sm:text-right"
                        >
                          Change measurements
                        </button>
                      </div>
                      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-4 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                          <p className="text-sm font-semibold text-slate-900">
                            {imageDecision === "none"
                              ? "No project images"
                              : `${photos.length} project ${
                                  photos.length === 1 ? "image" : "images"
                                } included`}
                          </p>
                          <p className="mt-1 text-xs text-slate-500">
                            This choice will be reflected in the saved project
                            and report.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setImageDecision("pending")}
                          className="text-left text-sm font-semibold text-blue-700 hover:text-blue-900 sm:text-right"
                        >
                          Change images
                        </button>
                      </div>
                      <div className="rounded-2xl bg-emerald-50 p-4 text-sm leading-6 text-emerald-900">
                        Your assessment is ready and will appear in the saved
                        report.
                      </div>
                      {isSent ? (
                        <div
                          className="rounded-3xl border border-emerald-200 bg-emerald-50 p-6 text-center shadow-sm"
                          role="status"
                        >
                          <span className="mx-auto flex size-11 items-center justify-center rounded-full bg-emerald-600 text-xl font-bold text-white">
                            ✓
                          </span>
                          <h4 className="mt-4 text-lg font-semibold text-emerald-950">
                            Project saved successfully
                          </h4>
                          <p className="mt-1 text-sm leading-6 text-emerald-900">
                            Review the report in your dashboard before taking
                            the project forward. You can check the details,
                            review any costs, and make changes there.
                          </p>
                          {measurementSaveError ? (
                            <p
                              className="mt-4 rounded-xl bg-amber-100 px-4 py-3 text-sm font-medium text-amber-950"
                              role="alert"
                            >
                              {measurementSaveError}
                            </p>
                          ) : null}
                          <div className="mt-5 flex flex-wrap justify-center gap-3">
                            <Link
                              href="/dashboard"
                              className="inline-flex min-h-11 items-center justify-center rounded-full bg-emerald-700 px-5 text-sm font-semibold text-white transition hover:bg-emerald-800"
                            >
                              Review report in dashboard
                            </Link>
                          </div>
                        </div>
                      ) : (
                        <form
                          onSubmit={sendEnquiry}
                          className="overflow-hidden rounded-3xl border-2 border-blue-200 bg-gradient-to-b from-blue-50 to-white shadow-sm"
                        >
                          <div className="border-b border-blue-100 px-5 py-5 sm:px-6">
                            <span className="inline-flex rounded-full bg-blue-700 px-3 py-1 text-xs font-bold uppercase tracking-wide text-white">
                              Final step
                            </span>
                            <h4 className="mt-3 text-xl font-semibold text-blue-950">
                              Confirm and save your project
                            </h4>
                            <p className="mt-2 text-sm leading-6 text-blue-900">
                              Add any final notes, check the confirmation, and
                              save the completed project to your BuildSimple
                              account.
                            </p>
                          </div>
                          <div className="space-y-5 px-5 py-6 sm:px-6">
                            <label className="block text-sm font-semibold text-slate-900">
                              <span className="flex items-center justify-between gap-3">
                                <span>Any other information</span>
                                <span className="text-xs font-medium text-slate-500">
                                  Optional
                                </span>
                              </span>
                            <textarea
                              value={additionalInformation}
                              onChange={(event) =>
                                setAdditionalInformation(event.target.value)
                              }
                              rows={6}
                              maxLength={4_000}
                              className="mt-2 w-full resize-y rounded-2xl border border-slate-200 bg-white px-4 py-3 font-normal leading-6 text-slate-900 shadow-sm outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
                              placeholder="For example: access restrictions, preferred contact times, or anything else the builder should know."
                            />
                              <span className="mt-2 block text-right text-xs font-normal text-slate-500">
                                {additionalInformation.length.toLocaleString()} /
                                4,000 characters
                              </span>
                            </label>
                            <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-slate-200 bg-white p-4 text-sm leading-6 text-slate-700 shadow-sm transition hover:border-blue-300">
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
                                  Include an early cost estimate
                                </strong>
                                Optional. BuildSimple will generate a detailed
                                initial UK project estimate when it creates the
                                report. At least one measured space is needed,
                                and every image must have a known
                                dimension reference. BuildSimple will compare
                                the evidence, then separate labour and
                                materials, task durations, and order
                                quantities. Insufficient detail produces
                                clearly labelled generic public-reference
                                guidance. Leave this clear for a faster report
                                without pricing.
                              </span>
                            </label>
                            <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-slate-200 bg-white p-4 text-sm leading-6 text-slate-700 shadow-sm transition hover:border-blue-300">
                              <input
                                type="checkbox"
                                checked={isConfirmed}
                                onChange={(event) =>
                                  setIsConfirmed(event.target.checked)
                                }
                                required
                                className="mt-0.5 size-5 shrink-0 accent-blue-700"
                              />
                              <span>
                                <strong className="block font-semibold text-slate-950">
                                  Save this project
                                </strong>
                                I confirm this project can be saved securely to
                                my BuildSimple account.
                              </span>
                            </label>
                            <div>
                              <button
                                type="submit"
                                disabled={!isConfirmed || isSending}
                                className="inline-flex min-h-12 w-full items-center justify-center rounded-full bg-blue-700 px-6 font-semibold text-white shadow-md shadow-blue-900/15 transition hover:bg-blue-800 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:shadow-none"
                              >
                                {isSending
                                  ? includeCostEstimate
                                    ? "Checking evidence, preparing estimate, and saving..."
                                    : "Preparing report and saving..."
                                  : "Confirm and save project"}
                              </button>
                              <p className="mt-3 text-center text-xs leading-5 text-slate-500">
                                No enquiry email is sent. Your project is saved
                                securely and the report is available to
                                download.
                              </p>
                            </div>
                            {sendError ? (
                              <p
                                className="rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700"
                                role="alert"
                              >
                                {sendError}
                              </p>
                            ) : null}
                          </div>
                        </form>
                      )}
                    </>
                  )}
                  <p className="text-xs leading-5 text-slate-500">
                    This early guidance is not a substitute for advice from
                    qualified planning, design, structural, or cost
                    professionals.
                  </p>
                </div>
              )}
              <div>
                <button
                  type="button"
                  onClick={restartConversation}
                  className="rounded-full border border-blue-200 bg-white px-5 py-2.5 text-sm font-semibold text-blue-700 transition hover:bg-blue-50"
                >
                  Start again
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="border-t border-slate-100 bg-white px-5 py-3 text-center text-xs text-slate-500">
        BuildSimple reviews the project only when you request an assessment.
        Applicant contact details are not included in the project assessment request.
      </div>
      </div>
    </>
  );
}
