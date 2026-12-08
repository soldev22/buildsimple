"use client";

import { FormEvent, useState } from "react";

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
    question: "Great to meet you! What would you like to build?",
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
    label: "Contact details",
    question: "Finally, how should we contact you about your project?",
    placeholder: "Name, email address, or phone number",
  },
];

type ProjectAnswers = Partial<
  Record<ProjectStep["key"], string>
>;

export default function ProjectConversation() {
  const [currentStep, setCurrentStep] = useState(0);
  const [currentAnswer, setCurrentAnswer] = useState("");
  const [answers, setAnswers] = useState<ProjectAnswers>({});

  const isComplete = currentStep === projectSteps.length;
  const activeStep = projectSteps[currentStep];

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
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    submitAnswer(currentAnswer);
  }

  function restartConversation() {
    setAnswers({});
    setCurrentAnswer("");
    setCurrentStep(0);
  }

  return (
    <div className="overflow-hidden rounded-3xl border border-blue-100 bg-white shadow-xl shadow-blue-950/10">
      <div className="flex items-center justify-between bg-blue-700 px-5 py-4 text-white sm:px-7">
        <div>
          <p className="font-semibold">BuildSimple project guide</p>
          <p className="text-sm text-blue-100">
            {isComplete
              ? "Your project brief is ready"
              : `Step ${currentStep + 1} of ${projectSteps.length}`}
          </p>
        </div>
        <span className="flex items-center gap-2 text-sm text-blue-100">
          <span className="size-2.5 rounded-full bg-emerald-300" />
          Online
        </span>
      </div>

      <div
        className="max-h-[34rem] min-h-[30rem] overflow-y-auto bg-slate-50 p-5 sm:p-7"
        aria-live="polite"
      >
        <div className="space-y-5">
          <div className="flex justify-start">
            <p className="max-w-[85%] rounded-2xl rounded-tl-sm bg-white px-4 py-3 leading-6 text-slate-700 shadow-sm">
              Hi! I’ll ask a few quick questions to understand your build
              project and create a simple brief.
            </p>
          </div>

          {projectSteps.slice(0, currentStep).map((step) => (
            <div key={step.key} className="space-y-3">
              <div className="flex justify-start">
                <p className="max-w-[85%] rounded-2xl rounded-tl-sm bg-white px-4 py-3 leading-6 text-slate-700 shadow-sm">
                  {step.question}
                </p>
              </div>
              <div className="flex justify-end">
                <p className="max-w-[85%] rounded-2xl rounded-tr-sm bg-blue-600 px-4 py-3 leading-6 text-white">
                  {answers[step.key]}
                </p>
              </div>
            </div>
          ))}

          {!isComplete && activeStep ? (
            <div className="space-y-4">
              <div className="flex justify-start">
                <p className="max-w-[85%] rounded-2xl rounded-tl-sm bg-white px-4 py-3 leading-6 text-slate-700 shadow-sm">
                  {activeStep.question}
                </p>
              </div>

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
                <form onSubmit={handleSubmit} className="flex items-end gap-3">
                  <label htmlFor={`answer-${activeStep.key}`} className="sr-only">
                    {activeStep.question}
                  </label>
                  {activeStep.multiline ? (
                    <textarea
                      id={`answer-${activeStep.key}`}
                      value={currentAnswer}
                      onChange={(event) => setCurrentAnswer(event.target.value)}
                      placeholder={activeStep.placeholder}
                      rows={4}
                      required
                      autoFocus
                      className="min-w-0 flex-1 resize-none rounded-2xl border border-slate-200 bg-white px-4 py-3 text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                    />
                  ) : (
                    <input
                      id={`answer-${activeStep.key}`}
                      value={currentAnswer}
                      onChange={(event) => setCurrentAnswer(event.target.value)}
                      placeholder={activeStep.placeholder}
                      required
                      autoFocus
                      className="min-w-0 flex-1 rounded-full border border-slate-200 bg-white px-4 py-3 text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                    />
                  )}
                  <button
                    type="submit"
                    disabled={!currentAnswer.trim()}
                    className="inline-flex min-h-12 items-center justify-center rounded-full bg-blue-600 px-5 font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-300"
                  >
                    Send
                  </button>
                </form>
              )}
            </div>
          ) : (
            <div className="space-y-5">
              <div className="flex justify-start">
                <p className="max-w-[85%] rounded-2xl rounded-tl-sm bg-white px-4 py-3 leading-6 text-slate-700 shadow-sm">
                  Thanks! Here’s the project brief we created together.
                </p>
              </div>
              <div className="rounded-2xl border border-blue-100 bg-white p-5 shadow-sm">
                <dl className="grid gap-4 sm:grid-cols-2">
                  {projectSteps.map((step) => (
                    <div key={step.key}>
                      <dt className="text-xs font-bold uppercase tracking-wide text-blue-600">
                        {step.label}
                      </dt>
                      <dd className="mt-1 leading-6 text-slate-700">
                        {answers[step.key]}
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>
              <button
                type="button"
                onClick={restartConversation}
                className="rounded-full border border-blue-200 bg-white px-5 py-2.5 text-sm font-semibold text-blue-700 transition hover:bg-blue-50"
              >
                Start again
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="border-t border-slate-100 bg-white px-5 py-3 text-center text-xs text-slate-500">
        Your answers stay in this browser session and are not submitted.
      </div>
    </div>
  );
}
