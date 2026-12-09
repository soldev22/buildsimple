import {
  AZURE_AI_SCOPE,
  getAzureCredential,
} from "@/lib/server/azure-credential";
import { requireDimensionSession } from "@/lib/server/dimension-auth";

type ProjectBrief = {
  projectType: string;
  budget: string;
  timeline: string;
  location: string;
  requirements: string;
};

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

type AssessmentRequest = {
  brief: ProjectBrief;
  round: number;
  followUpAnswers: FollowUpAnswer[];
};

const requiredFields: (keyof ProjectBrief)[] = [
  "projectType",
  "budget",
  "timeline",
  "location",
  "requirements",
];

function parseProjectBrief(value: unknown): ProjectBrief | null {
  if (!value || typeof value !== "object") {
    return null;
  }

  const candidate = value as Record<string, unknown>;

  for (const field of requiredFields) {
    const fieldValue = candidate[field];

    if (
      typeof fieldValue !== "string" ||
      !fieldValue.trim() ||
      fieldValue.length > 2_000
    ) {
      return null;
    }
  }

  return {
    projectType: (candidate.projectType as string).trim(),
    budget: (candidate.budget as string).trim(),
    timeline: (candidate.timeline as string).trim(),
    location: (candidate.location as string).trim(),
    requirements: (candidate.requirements as string).trim(),
  };
}

function parseAssessmentRequest(value: unknown): AssessmentRequest | null {
  if (!value || typeof value !== "object") {
    return null;
  }

  const candidate = value as Record<string, unknown>;
  const brief = parseProjectBrief(candidate.brief);
  const round = candidate.round;
  const rawFollowUpAnswers = candidate.followUpAnswers;

  if (
    !brief ||
    typeof round !== "number" ||
    !Number.isInteger(round) ||
    round < 1 ||
    round > 3 ||
    !Array.isArray(rawFollowUpAnswers) ||
    rawFollowUpAnswers.length > 12
  ) {
    return null;
  }

  const followUpAnswers: FollowUpAnswer[] = [];

  for (const item of rawFollowUpAnswers) {
    if (!item || typeof item !== "object") {
      return null;
    }

    const answer = item as Record<string, unknown>;

    if (
      typeof answer.question !== "string" ||
      typeof answer.answer !== "string" ||
      !answer.question.trim() ||
      !answer.answer.trim() ||
      answer.question.length > 1_000 ||
      answer.answer.length > 2_000
    ) {
      return null;
    }

    followUpAnswers.push({
      question: answer.question.trim(),
      answer: answer.answer.trim(),
    });
  }

  return { brief, round, followUpAnswers };
}

function parseAssessment(
  value: unknown,
  isFinalRound: boolean,
): ProjectAssessment | null {
  if (!value || typeof value !== "object") {
    return null;
  }

  const candidate = value as Record<string, unknown>;
  const isNonEmptyStringArray = (items: unknown): items is string[] =>
    Array.isArray(items) &&
    items.length > 0 &&
    items.every((item) => typeof item === "string" && item.trim());
  const isStringArray = (items: unknown): items is string[] =>
    Array.isArray(items) &&
    items.every((item) => typeof item === "string" && item.trim());

  if (
    typeof candidate.summary !== "string" ||
    typeof candidate.feasibility !== "string" ||
    !isNonEmptyStringArray(candidate.risks) ||
    !isNonEmptyStringArray(candidate.recommendations) ||
    !isStringArray(candidate.questions) ||
    (!isFinalRound && candidate.questions.length > 6) ||
    (isFinalRound && candidate.questions.length !== 0)
  ) {
    return null;
  }

  return {
    summary: candidate.summary,
    feasibility: candidate.feasibility,
    risks: candidate.risks,
    recommendations: candidate.recommendations,
    questions: candidate.questions,
  };
}

export async function POST(request: Request) {
  const session = await requireDimensionSession();
  if (!session?.subject) {
    return Response.json(
      { error: "Sign in securely before planning a project." },
      { status: 401 },
    );
  }

  const endpoint = process.env.AZURE_AI_ENDPOINT;
  const deployment = process.env.AZURE_AI_MODEL_DEPLOYMENT;

  if (!endpoint || !deployment) {
    console.error(
      "BuildSimple assessment is missing its model configuration.",
    );
    return Response.json(
      { error: "The AI assessment service is not configured." },
      { status: 503 },
    );
  }

  let assessmentRequest: AssessmentRequest | null;

  try {
    assessmentRequest = parseAssessmentRequest(await request.json());
  } catch (error) {
    console.error("Unable to parse the project assessment request.", error);
    return Response.json({ error: "The project brief is invalid." }, { status: 400 });
  }

  if (!assessmentRequest) {
    return Response.json({ error: "The project brief is invalid." }, { status: 400 });
  }

  try {
    const { brief, round, followUpAnswers } = assessmentRequest;
    const isFinalRound = round === 3;
    const accessToken = await getAzureCredential().getToken(AZURE_AI_SCOPE);

    if (!accessToken) {
      throw new Error("Azure Identity returned no access token.");
    }

    const azureResponse = await fetch(
      `${endpoint.replace(/\/$/, "")}/models/chat/completions?api-version=2024-05-01-preview`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken.token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: deployment,
          messages: [
            {
              role: "system",
              content:
                `You are a careful UK building-project planning assistant. This is assessment round ${round} of 3. Assess and progressively refine the supplied brief using all earlier follow-up answers without presenting estimates as professional advice. Return JSON with exactly these fields: summary (string), feasibility (string), risks (array of 3 concise strings), recommendations (array of 3 concise strings), and questions (${isFinalRound ? "an empty array because this is the final round" : "an array containing only the specific unanswered questions needed to clarify the brief, up to 6 questions; return an empty array when the brief is already sufficiently clear"}). Do not ask for contact details or repeat an earlier question. Mention when local planning, structural, cost, or professional checks may be needed.`,
            },
            {
              role: "user",
              content: JSON.stringify({ brief, followUpAnswers }),
            },
          ],
          max_completion_tokens: 1_500,
          response_format: { type: "json_object" },
        }),
      },
    );

    if (!azureResponse.ok) {
      const azureError = (await azureResponse.json().catch(() => null)) as {
        error?: { code?: string };
      } | null;
      console.error("BuildSimple assessment request failed.", {
        status: azureResponse.status,
        code: azureError?.error?.code,
      });
      return Response.json(
        { error: "BuildSimple could not assess the project right now." },
        { status: 502 },
      );
    }

    const azureResult = (await azureResponse.json()) as {
      choices?: { message?: { content?: string } }[];
    };
    const content = azureResult.choices?.[0]?.message?.content;

    if (!content) {
      console.error("BuildSimple received no assessment content.");
      return Response.json(
        { error: "BuildSimple returned an empty assessment." },
        { status: 502 },
      );
    }

    const assessment = parseAssessment(JSON.parse(content), isFinalRound);

    if (!assessment) {
      console.error("BuildSimple received an invalid assessment shape.");
      return Response.json(
        { error: "BuildSimple returned an invalid assessment." },
        { status: 502 },
      );
    }

    return Response.json({ assessment });
  } catch (error) {
    console.error("BuildSimple assessment failed.", error);
    return Response.json(
      { error: "The AI assessment service is currently unavailable." },
      { status: 500 },
    );
  }
}
