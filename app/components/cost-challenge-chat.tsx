"use client";

import { useState } from "react";
import type { CostChallengeMessage } from "@/lib/cost-challenge";
import {
  calculateMidpointEstimate,
  type CostEstimate,
} from "@/lib/cost-estimate";

type CostChallengeChatProps = {
  projectId: string;
  estimate: CostEstimate;
  initialMessages: CostChallengeMessage[];
  onMessagesChange?: (messages: CostChallengeMessage[]) => void;
};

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

function scenarioDifference(current: number, scenario: number) {
  const difference = scenario - current;
  if (difference < 0) {
    return `Potential reduction ${pounds(Math.abs(difference))}`;
  }
  if (difference > 0) {
    return `Potential increase ${pounds(difference)}`;
  }
  return "No estimated cost change";
}

export default function CostChallengeChat({
  projectId,
  estimate,
  initialMessages,
  onMessagesChange,
}: CostChallengeChatProps) {
  const midpoint = calculateMidpointEstimate(estimate);
  const [messages, setMessages] = useState(initialMessages);
  const [question, setQuestion] = useState("");
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function submitQuestion() {
    const trimmedQuestion = question.trim();
    if (!trimmedQuestion) {
      return;
    }

    setIsSubmitting(true);
    setError("");
    try {
      const response = await fetch("/api/project-cost-challenge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ projectId, question: trimmedQuestion }),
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
      const updatedMessages = [...messages, ...result.messages];
      setMessages(updatedMessages);
      onMessagesChange?.(updatedMessages);
      setQuestion("");
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : "That cost scenario could not be compared.",
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <section>
      <p className="text-xs font-bold uppercase tracking-[0.16em] text-blue-700">
        Preview only
      </p>
      <h4 className="mt-1 text-lg font-bold text-slate-950">
        Challenge this estimate
      </h4>
      <p className="mt-2 text-sm leading-6 text-slate-600">
        Ask what would happen if the scope changed. Comparisons are saved with
        the project but never replace the report estimate. Potential
        regulatory, accessibility, safety, and planning constraints will be
        highlighted.
      </p>

      {messages.length > 0 ? (
        <div className="mt-4 max-h-[34rem] space-y-3 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-3 sm:p-4">
          {messages.map((message) => (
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
                            {pounds(midpoint.total)}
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
                          midpoint.total,
                          calculateMidpointEstimate(
                            message.scenario.scenarioEstimate,
                          ).total,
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
                      No defensible numeric change was made to the estimate.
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
          void submitQuestion();
        }}
      >
        <label className="block text-sm font-semibold text-slate-800">
          Ask a what-if question
          <textarea
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            rows={3}
            maxLength={2_000}
            placeholder="For example: What changes if we do not make the new space wheelchair accessible?"
            className="mt-2 min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-slate-950 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
          />
        </label>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs text-slate-500">
            {question.length.toLocaleString()} / 2,000
          </span>
          <button
            type="submit"
            disabled={!question.trim() || isSubmitting}
            className="min-h-11 rounded-full bg-blue-700 px-5 text-sm font-semibold text-white transition hover:bg-blue-800 disabled:cursor-wait disabled:bg-slate-400"
          >
            {isSubmitting ? "Comparing scenario..." : "Compare costs"}
          </button>
        </div>
        {error ? (
          <p
            className="mt-3 rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700"
            role="alert"
          >
            {error}
          </p>
        ) : null}
      </form>
    </section>
  );
}
