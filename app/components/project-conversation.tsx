"use client";

import Image from "next/image";
import { signIn as authSignIn, signOut as authSignOut } from "next-auth/react";
import {
  ChangeEvent,
  FormEvent,
  useEffect,
  useRef,
  useState,
} from "react";
import PhotoDimensioner, {
  type PhotoDimensionerHandle,
} from "./photo-dimensioner";

type ProjectStep = {
  key:
    | "projectType"
    | "budget"
    | "timeline"
    | "location"
    | "requirements"
    | "contact";
  label: string;
  question: string;
  placeholder?: string;
  options?: string[];
  multiline?: boolean;
};

const projectSteps: ProjectStep[] = [
  {
    key: "projectType",
    label: "Project type",
    question: "",
    options: [
      "New home",
      "Extension",
      "Renovation",
      "Commercial space",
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
    key: "location",
    label: "Location",
    question: "Where will the project be located?",
    placeholder: "Town, city, or postcode",
  },
  {
    key: "requirements",
    label: "Requirements",
    question:
      "Tell us a little more about your plans, priorities, and must-haves.",
    placeholder: "Describe the space, style, or result you have in mind...",
    multiline: true,
  },
  {
    key: "contact",
    label: "Your name",
    question: "Finally, what name should we use for this project?",
    placeholder: "Your name",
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
  const [assessmentRound, setAssessmentRound] = useState(0);
  const [followUpAnswers, setFollowUpAnswers] = useState<FollowUpAnswer[]>([]);
  const [currentFollowUpAnswers, setCurrentFollowUpAnswers] = useState<
    Record<string, string>
  >({});
  const [additionalInformation, setAdditionalInformation] = useState("");
  const [isConfirmed, setIsConfirmed] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [sendError, setSendError] = useState("");
  const [isSent, setIsSent] = useState(false);
  const [photos, setPhotos] = useState<ProjectPhoto[]>([]);
  const [photoError, setPhotoError] = useState("");
  const [measurementStepComplete, setMeasurementStepComplete] = useState(false);
  const [measurementSaveError, setMeasurementSaveError] = useState("");
  const [reportDownload, setReportDownload] = useState<{
    url: string;
    fileName: string;
  } | null>(null);
  const dimensionerRef = useRef<PhotoDimensionerHandle>(null);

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

  async function beginSignIn() {
    setAuthError("");
    try {
      await authSignIn("microsoft-entra-id", {
        redirectTo: "/#project-chat",
      });
    } catch (error) {
      setAuthError(
        error instanceof Error
          ? error.message
          : "Secure sign-in could not be started.",
      );
    }
  }

  async function signOut() {
    await authSignOut({ redirectTo: "/#project-chat" });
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
    setCurrentAnswer("");
    setCurrentStep((step) => step + 1);

    if (activeStep.key === "contact") {
      void requestAssessment();
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    submitAnswer(currentAnswer);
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
    setIsConfirmed(false);
    setSendError("");
    setIsSent(false);
    photos.forEach((photo) => URL.revokeObjectURL(photo.previewUrl));
    if (reportDownload) {
      URL.revokeObjectURL(reportDownload.url);
    }
    setPhotos([]);
    setPhotoError("");
    setMeasurementStepComplete(false);
    setMeasurementSaveError("");
    setReportDownload(null);
    setCurrentStep(0);
  }

  async function requestAssessment(newAnswers: FollowUpAnswer[] = []) {
    setAssessmentError("");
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

  function addPhotos(event: ChangeEvent<HTMLInputElement>) {
    const selected = Array.from(event.target.files ?? []);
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
    event.target.value = "";
  }

  function removePhoto(id: string) {
    setPhotos((current) => {
      const photo = current.find((item) => item.id === id);
      if (photo) {
        URL.revokeObjectURL(photo.previewUrl);
      }
      return current.filter((item) => item.id !== id);
    });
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

    if (!assessment || assessment.questions.length > 0 || !isConfirmed) {
      return;
    }
    if (photos.some((photo) => !photo.description.trim())) {
      setPhotoError("Please describe what is shown in every uploaded photo.");
      return;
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
          location: answers.location,
          requirements: answers.requirements,
          contact: answers.contact,
          additionalInformation,
          followUpAnswers,
          assessment,
          photos: uploadedPhotos,
          confirmed: true,
        }),
      });
      const result = (await response.json()) as {
        saved?: boolean;
        enquiryId?: string;
        reportBase64?: string;
        reportFileName?: string;
        error?: string;
      };

      if (
        !response.ok ||
        !result.saved ||
        !result.enquiryId ||
        !result.reportBase64 ||
        !result.reportFileName
      ) {
        throw new Error(result.error ?? "The enquiry could not be sent.");
      }

      const reportBytes = Uint8Array.from(atob(result.reportBase64), (value) =>
        value.charCodeAt(0),
      );
      const reportUrl = URL.createObjectURL(
        new Blob([reportBytes], { type: "application/pdf" }),
      );
      setReportDownload({
        url: reportUrl,
        fileName: result.reportFileName,
      });
      try {
        await dimensionerRef.current?.saveToProject(result.enquiryId);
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
        <button
          type="button"
          onClick={() => void beginSignIn()}
          className="mt-6 min-h-12 rounded-full bg-blue-700 px-6 font-semibold text-white transition hover:bg-blue-800"
        >
          Sign in securely
        </button>
        {authError ? (
          <p className="mt-4 text-sm font-medium text-red-700" role="alert">
            {authError}
          </p>
        ) : null}
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-3xl border border-blue-100 bg-white shadow-xl shadow-blue-950/10">
      <div className="flex items-center justify-between bg-blue-700 px-5 py-4 text-white sm:px-7">
        <div className="flex items-center gap-2">
          <p className="font-semibold">Tell us about your project...</p>
          <div className="group relative">
            <button
              type="button"
              aria-label="How to describe your project"
              aria-describedby="project-description-tip"
              className="flex size-7 items-center justify-center rounded-full border border-blue-200 text-sm font-bold text-white transition hover:bg-blue-600 focus:outline-none focus:ring-2 focus:ring-white"
            >
              i
            </button>
            <div
              id="project-description-tip"
              role="tooltip"
              className="invisible absolute left-0 top-full z-20 mt-3 w-72 rounded-2xl bg-white p-4 text-sm font-normal leading-6 text-slate-700 opacity-0 shadow-xl ring-1 ring-slate-200 transition-opacity group-hover:visible group-hover:opacity-100 group-focus-within:visible group-focus-within:opacity-100"
            >
              For the clearest response, tell us who the project is for, what
              you want to achieve, where it is, when you would like it
              completed, and how you expect the finished space to work for
              you.
            </div>
          </div>
        </div>
        <div className="text-right text-sm">
          <p className="text-blue-100">{session.email}</p>
          <button
            type="button"
            onClick={() => void signOut()}
            className="font-semibold text-white hover:text-blue-100"
          >
            Sign out
          </button>
        </div>
      </div>

      <div
        className="min-h-[70vh] max-h-[70vh] overflow-y-auto bg-slate-50 p-5 sm:min-h-[46rem] sm:max-h-[46rem] sm:p-7"
        aria-live="polite"
      >
        <div className="space-y-5">
          {projectSteps.slice(0, currentStep).map((step) => (
            <div key={step.key} className="space-y-3">
              {step.question ? (
                <div className="flex justify-start">
                  <p className="max-w-[85%] rounded-2xl rounded-tl-sm bg-white px-4 py-3 leading-6 text-slate-700 shadow-sm">
                    {step.question}
                  </p>
                </div>
              ) : null}
              <div className="flex justify-end">
                <p className="max-w-[85%] rounded-2xl rounded-tr-sm bg-blue-600 px-4 py-3 leading-6 text-white">
                  {answers[step.key]}
                </p>
              </div>
            </div>
          ))}

          {!isComplete && activeStep ? (
            <div className="space-y-4">
              {activeStep.question ? (
                <div className="flex justify-start">
                  <p className="max-w-[85%] rounded-2xl rounded-tl-sm bg-white px-4 py-3 leading-6 text-slate-700 shadow-sm">
                    {activeStep.question}
                  </p>
                </div>
              ) : null}

              {activeStep.options ? (
                <div className="flex flex-wrap gap-2">
                  {activeStep.options.map((option) => (
                    <button
                      key={option}
                      type="button"
                      onClick={() => submitAnswer(option)}
                      className="rounded-full border border-blue-200 bg-white px-4 py-2 text-sm font-medium text-blue-700 transition hover:border-blue-600 hover:bg-blue-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
                    >
                      {option}
                    </button>
                  ))}
                </div>
              ) : (
                <form onSubmit={handleSubmit}>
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
                      required
                      autoFocus
                      className="w-full resize-none rounded-2xl border border-slate-200 bg-white px-4 py-3 text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                    />
                  ) : (
                    <input
                      id={`answer-${activeStep.key}`}
                      value={currentAnswer}
                      onChange={(event) => setCurrentAnswer(event.target.value)}
                      placeholder={activeStep.placeholder}
                      required
                      autoFocus
                      className="w-full rounded-full border border-slate-200 bg-white px-4 py-3 text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                    />
                  )}
                  <p className="mt-2 px-2 text-xs text-slate-500">
                    Press Enter to continue
                    {activeStep.multiline ? "; use Shift+Enter for a new line" : ""}.
                  </p>
                </form>
              )}
            </div>
          ) : (
            <div className="space-y-5">
              <div className="flex justify-start">
                <p className="max-w-[85%] rounded-2xl rounded-tl-sm bg-white px-4 py-3 leading-6 text-slate-700 shadow-sm">
                  Thanks! BuildSimple is now reviewing the information you
                  provided.
                </p>
              </div>
              {!assessment ? (
                <div className="rounded-2xl border border-blue-200 bg-blue-50 p-5">
                  <h3 className="font-semibold text-blue-950">
                    BuildSimple is reviewing your project
                  </h3>
                  <p className="mt-2 text-sm leading-6 text-blue-900">
                    We’re preparing an assessment with risks, recommendations,
                    and any further questions needed to clarify the brief. Your
                    contact details are not sent to the AI.
                  </p>
                  {isAssessing ? (
                    <p className="mt-4 text-sm font-semibold text-blue-700">
                      Reviewing your project...
                    </p>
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
                  {assessment.questions.length === 0 ? (
                    <>
                      <div>
                        <p className="text-xs font-bold uppercase tracking-wide text-blue-600">
                          BuildSimple assessment
                        </p>
                        <h3 className="mt-2 text-lg font-semibold text-slate-950">
                          {assessment.summary}
                        </h3>
                        <p className="mt-2 leading-7 text-slate-700">
                          {assessment.feasibility}
                        </p>
                      </div>
                      {[
                        { title: "Risks to consider", items: assessment.risks },
                        {
                          title: "Recommended next steps",
                          items: assessment.recommendations,
                        },
                      ].map((section) => (
                        <div key={section.title}>
                          <h4 className="font-semibold text-slate-950">
                            {section.title}
                          </h4>
                          <ul className="mt-2 space-y-2 text-sm leading-6 text-slate-700">
                            {section.items.map((item) => (
                              <li key={item} className="flex gap-2">
                                <span className="font-bold text-blue-600">•</span>
                                <span>{item}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      ))}
                    </>
                  ) : null}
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
                  ) : (
                    <>
                      <div className="rounded-2xl bg-emerald-50 p-4 text-sm leading-6 text-emerald-900">
                        Final assessment complete. It includes all of the
                        information gathered during the review.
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
                            Your confirmed project has been saved securely and
                            is ready to download with its photo measurements.
                          </p>
                          {measurementSaveError ? (
                            <p
                              className="mt-4 rounded-xl bg-amber-100 px-4 py-3 text-sm font-medium text-amber-950"
                              role="alert"
                            >
                              {measurementSaveError}
                            </p>
                          ) : null}
                          {reportDownload ? (
                            <div className="mt-5 flex justify-center">
                              <a
                                href={reportDownload.url}
                                download={reportDownload.fileName}
                                className="inline-flex min-h-11 items-center justify-center rounded-full bg-emerald-700 px-5 text-sm font-semibold text-white transition hover:bg-emerald-800"
                              >
                                Download project report
                              </a>
                            </div>
                          ) : null}
                        </div>
                      ) : (
                        <>
                        <div
                          className={
                            measurementStepComplete ? "hidden" : "space-y-5"
                          }
                        >
                          <div className="rounded-2xl border border-blue-200 bg-blue-50 p-5">
                            <p className="text-xs font-bold uppercase tracking-wide text-blue-700">
                              Optional project step
                            </p>
                            <h4 className="mt-2 text-xl font-semibold text-blue-950">
                              Add and measure project photos
                            </h4>
                            <p className="mt-2 text-sm leading-6 text-blue-900">
                              Add photos, mark a known reference, and draw
                              approximate measurements before final confirmation.
                            </p>
                          </div>
                          <PhotoDimensioner ref={dimensionerRef} embedded />
                          <button
                            type="button"
                            onClick={() => setMeasurementStepComplete(true)}
                            className="inline-flex min-h-12 w-full items-center justify-center rounded-full bg-blue-700 px-6 font-semibold text-white transition hover:bg-blue-800"
                          >
                            Continue to final confirmation
                          </button>
                        </div>
                        {measurementStepComplete ? (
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
                            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                                <div>
                                  <h5 className="font-semibold text-slate-950">
                                    Project photos
                                  </h5>
                                  <p className="mt-1 text-xs leading-5 text-slate-500">
                                    Optional. Add as many as needed, up to 5 MB
                                    each. Every photo needs a short description.
                                  </p>
                                </div>
                                <label className="inline-flex min-h-10 cursor-pointer items-center justify-center rounded-full border border-blue-200 bg-blue-50 px-4 text-sm font-semibold text-blue-700 transition hover:bg-blue-100">
                                  Add photos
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
                                <div className="mt-4 space-y-4">
                                  {photos.map((photo, index) => (
                                    <div
                                      key={photo.id}
                                      className="rounded-2xl border border-slate-200 bg-slate-50 p-3"
                                    >
                                      <div className="flex gap-3">
                                        <Image
                                          src={photo.previewUrl}
                                          alt=""
                                          width={96}
                                          height={96}
                                          unoptimized
                                          className="size-24 shrink-0 rounded-xl object-cover"
                                        />
                                        <div className="min-w-0 flex-1">
                                          <p className="truncate text-sm font-semibold text-slate-900">
                                            Photo {index + 1}: {photo.file.name}
                                          </p>
                                          <p className="mt-1 text-xs text-slate-500">
                                            {(photo.file.size / 1024 / 1024).toFixed(
                                              1,
                                            )}{" "}
                                            MB
                                          </p>
                                          <button
                                            type="button"
                                            onClick={() => removePhoto(photo.id)}
                                            className="mt-2 text-xs font-semibold text-red-700 hover:text-red-800"
                                          >
                                            Remove photo
                                          </button>
                                        </div>
                                      </div>
                                      <label className="mt-3 block text-sm font-medium text-slate-800">
                                        What does this photo show?
                                        <textarea
                                          value={photo.description}
                                          onChange={(event) =>
                                            setPhotos((current) =>
                                              current.map((item) =>
                                                item.id === photo.id
                                                  ? {
                                                      ...item,
                                                      description:
                                                        event.target.value,
                                                    }
                                                  : item,
                                              ),
                                            )
                                          }
                                          rows={3}
                                          maxLength={2_000}
                                          required
                                          placeholder="Describe the area, condition, or detail the builder should notice."
                                          className="mt-2 w-full resize-y rounded-xl border border-slate-200 bg-white px-3 py-2.5 font-normal leading-6 text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                                        />
                                      </label>
                                    </div>
                                  ))}
                                </div>
                              ) : null}
                              {photoError ? (
                                <p
                                  className="mt-3 text-sm font-medium text-red-700"
                                  role="alert"
                                >
                                  {photoError}
                                </p>
                              ) : null}
                            </div>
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
                                  I’ve checked my project details
                                </strong>
                                I confirm the information is accurate and can be
                                saved securely to my BuildSimple account.
                              </span>
                            </label>
                            <div>
                              <button
                                type="submit"
                                disabled={!isConfirmed || isSending}
                                className="inline-flex min-h-12 w-full items-center justify-center rounded-full bg-blue-700 px-6 font-semibold text-white shadow-md shadow-blue-900/15 transition hover:bg-blue-800 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:shadow-none"
                              >
                                {isSending
                                  ? "Preparing report and saving..."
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
                        ) : null}
                        </>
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
        Project details are reviewed automatically by BuildSimple after the brief
        is complete. Contact details are never included.
      </div>
    </div>
  );
}
