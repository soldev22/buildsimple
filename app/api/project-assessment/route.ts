import {
  AZURE_AI_SCOPE,
  getAzureCredential,
} from "@/lib/server/azure-credential";
import { requireDimensionSession } from "@/lib/server/dimension-auth";
import type { CostEstimate } from "@/lib/cost-estimate";
import { createEvidenceCheckedEstimate } from "@/lib/server/project-costing";
import {
  validatePricingPhotoMeasurements,
  type PhotoMeasurementEvidence,
} from "@/lib/project-pricing";
import {
  parseProjectSpaces,
  type ProjectSpace,
} from "@/lib/project-spaces";

type ProjectBrief = {
  projectType: string;
  budget: string;
  timeline: string;
  propertyAge: string;
  buildType: string;
  location: string;
  requirements: string;
};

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

type AssessmentRequest = {
  mode: "assessment";
  brief: ProjectBrief;
  round: number;
  followUpAnswers: FollowUpAnswer[];
};

type EstimateRequest = {
  mode: "estimate";
  brief: ProjectBrief;
  followUpAnswers: FollowUpAnswer[];
  photoEvidence: {
    originalName: string;
    description: string;
    observation: string;
  }[];
  measurementEvidence: PhotoMeasurementEvidence[];
  projectSpaces: ProjectSpace[];
};

type ProjectRequest = AssessmentRequest | EstimateRequest;

const requiredFields: (keyof ProjectBrief)[] = [
  "projectType",
  "budget",
  "timeline",
  "propertyAge",
  "buildType",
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
      fieldValue.length > (field === "requirements" ? 4_000 : 2_000)
    ) {
      return null;
    }
  }

  return {
    projectType: (candidate.projectType as string).trim(),
    budget: (candidate.budget as string).trim(),
    timeline: (candidate.timeline as string).trim(),
    propertyAge: (candidate.propertyAge as string).trim(),
    buildType: (candidate.buildType as string).trim(),
    location: (candidate.location as string).trim(),
    requirements: (candidate.requirements as string).trim(),
  };
}

function parseFollowUpAnswers(value: unknown): FollowUpAnswer[] | null {
  if (!Array.isArray(value) || value.length > 12) {
    return null;
  }

  const followUpAnswers: FollowUpAnswer[] = [];

  for (const item of value) {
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
      answer.answer.length > 4_000
    ) {
      return null;
    }

    followUpAnswers.push({
      question: answer.question.trim(),
      answer: answer.answer.trim(),
    });
  }

  return followUpAnswers;
}

function parseProjectRequest(value: unknown): ProjectRequest | null {
  if (!value || typeof value !== "object") {
    return null;
  }

  const candidate = value as Record<string, unknown>;
  const brief = parseProjectBrief(candidate.brief);
  const followUpAnswers = parseFollowUpAnswers(candidate.followUpAnswers);

  if (!brief || !followUpAnswers) {
    return null;
  }

  if (candidate.mode === "estimate") {
    const rawPhotoEvidence = candidate.photoEvidence ?? [];
    if (!Array.isArray(rawPhotoEvidence) || rawPhotoEvidence.length > 12) {
      return null;
    }
    const photoEvidence: EstimateRequest["photoEvidence"] = [];
    for (const item of rawPhotoEvidence) {
      if (!item || typeof item !== "object") {
        return null;
      }
      const photo = item as Record<string, unknown>;
      if (
        typeof photo.originalName !== "string" ||
        typeof photo.description !== "string" ||
        typeof photo.observation !== "string" ||
        !photo.originalName.trim() ||
        !photo.description.trim() ||
        !photo.observation.trim() ||
        photo.originalName.length > 255 ||
        photo.description.length > 2_000 ||
        photo.observation.length > 2_000
      ) {
        return null;
      }
      photoEvidence.push({
        originalName: photo.originalName.trim(),
        description: photo.description.trim(),
        observation: photo.observation.trim(),
      });
    }
    const measurementError = validatePricingPhotoMeasurements(
      candidate.measurementEvidence,
      photoEvidence.map((photo) => photo.originalName),
    );
    if (measurementError) {
      return null;
    }
    const projectSpaces = parseProjectSpaces(candidate.projectSpaces);
    if (!projectSpaces) {
      return null;
    }
    return {
      mode: "estimate",
      brief,
      followUpAnswers,
      photoEvidence,
      measurementEvidence:
        candidate.measurementEvidence as PhotoMeasurementEvidence[],
      projectSpaces,
    };
  }

  const round = candidate.round;

  if (
    (candidate.mode !== undefined && candidate.mode !== "assessment") ||
    typeof round !== "number" ||
    !Number.isInteger(round) ||
    round < 1 ||
    round > 3
  ) {
    return null;
  }

  return { mode: "assessment", brief, round, followUpAnswers };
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
    (!isFinalRound &&
      (candidate.questions.length < 1 || candidate.questions.length > 6)) ||
    (isFinalRound && candidate.questions.length !== 0) ||
    candidate.estimate !== null
  ) {
    return null;
  }

  return {
    summary: candidate.summary,
    feasibility: candidate.feasibility,
    risks: candidate.risks,
    recommendations: candidate.recommendations,
    questions: candidate.questions,
    estimate: null,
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
      { error: "The project assessment service is not configured." },
      { status: 503 },
    );
  }

  let projectRequest: ProjectRequest | null;

  try {
    projectRequest = parseProjectRequest(await request.json());
  } catch (error) {
    console.error("Unable to parse the project assessment request.", error);
    return Response.json({ error: "The project brief is invalid." }, { status: 400 });
  }

  if (!projectRequest) {
    return Response.json({ error: "The project brief is invalid." }, { status: 400 });
  }

  try {
    const { brief, followUpAnswers } = projectRequest;
    if (projectRequest.mode === "estimate") {
      if (projectRequest.projectSpaces.length === 0) {
        return Response.json(
          {
            error:
              "Add at least one space with its length, width, and height before requesting a cost estimate.",
          },
          { status: 400 },
        );
      }
      return Response.json(
        await createEvidenceCheckedEstimate({
          brief,
          followUpAnswers,
          photoEvidence: projectRequest.photoEvidence,
          measurementEvidence: projectRequest.measurementEvidence,
          projectSpaces: projectRequest.projectSpaces,
          tenantId: session.tenantId,
        }),
      );
    }

    const round = projectRequest.round;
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
                `You are a careful UK home-project planning assistant writing for an ordinary homeowner with no building knowledge. This is assessment round ${round} of 3. Use short, plain English and explain any unavoidable building term. Assess and progressively refine the supplied brief using all earlier answers. Return JSON with exactly these fields: summary (string), feasibility (string), risks (array of 3 concise plain-English strings), recommendations (array of 3 practical plain-English strings), questions (${isFinalRound ? "an empty array because this is the final round" : "an array of 1 to 6 simple questions a homeowner can answer without technical knowledge; never return an empty array before the final round"}), and estimate (null because costs are generated only when explicitly requested during report creation). Do not ask for contact details, repeat an earlier question, or ask the homeowner to make technical design decisions. Clearly say when a council or qualified professional needs to check something.`,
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

    const parsedContent = JSON.parse(content);

    const assessment = parseAssessment(parsedContent, isFinalRound);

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
      { error: "The project assessment service is currently unavailable." },
      { status: 500 },
    );
  }
}
