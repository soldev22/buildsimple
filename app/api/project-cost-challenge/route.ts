import {
  parseCostChallengeMessages,
  type CostChallengeMessage,
} from "@/lib/cost-challenge";
import { parseCostEstimate } from "@/lib/cost-estimate";
import { requireDimensionSession } from "@/lib/server/dimension-auth";
import { createCostChallengeScenario } from "@/lib/server/project-cost-challenge";
import {
  getProjectEnquiry,
  updateProjectEnquiry,
} from "@/lib/server/project-store";

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function text(value: unknown, maximumLength: number) {
  return typeof value === "string" &&
    value.trim().length > 0 &&
    value.length <= maximumLength
    ? value.trim()
    : null;
}

function sameOrigin(request: Request) {
  return request.headers.get("origin") === new URL(request.url).origin;
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) {
    return Response.json(
      { error: "The cost comparison request is not allowed." },
      { status: 403 },
    );
  }
  const session = await requireDimensionSession();
  if (!session?.subject) {
    return Response.json(
      { error: "Sign in securely before comparing project costs." },
      { status: 401 },
    );
  }

  let projectId: string | null = null;
  let question: string | null = null;
  try {
    const body = (await request.json()) as Record<string, unknown>;
    projectId = text(body.projectId, 100);
    question = text(body.question, 2_000);
  } catch {
    return Response.json(
      { error: "The cost comparison request is invalid." },
      { status: 400 },
    );
  }
  if (!projectId || !uuidPattern.test(projectId) || !question) {
    return Response.json(
      { error: "Add a valid question about this estimate." },
      { status: 400 },
    );
  }

  try {
    const project = await getProjectEnquiry(session, projectId);
    if (!project) {
      return Response.json(
        { error: "The project was not found." },
        { status: 404 },
      );
    }
    const data = JSON.parse(project.data) as Record<string, unknown>;
    const assessment =
      data.assessment && typeof data.assessment === "object"
        ? (data.assessment as Record<string, unknown>)
        : null;
    const estimate = parseCostEstimate(assessment?.estimate);
    if (!assessment || !estimate) {
      return Response.json(
        { error: "Generate a project cost estimate before challenging costs." },
        { status: 409 },
      );
    }

    const followUpAnswers = Array.isArray(data.followUpAnswers)
      ? data.followUpAnswers.flatMap((item) => {
          if (!item || typeof item !== "object") {
            return [];
          }
          const answer = item as Record<string, unknown>;
          const answerQuestion = text(answer.question, 1_000);
          const answerText = text(answer.answer, 4_000);
          return answerQuestion && answerText
            ? [{ question: answerQuestion, answer: answerText }]
            : [];
        })
      : [];
    const history =
      typeof data.costChallengeMessages === "undefined"
        ? []
        : parseCostChallengeMessages(data.costChallengeMessages, estimate);
    if (!history) {
      throw new Error("Stored cost challenge history is invalid.");
    }
    const scenario = await createCostChallengeScenario({
      project: {
        projectType: text(data.projectType, 120) ?? "Not recorded",
        budget: text(data.budget, 120) ?? "Not recorded",
        timeline: text(data.timeline, 120) ?? "Not recorded",
        propertyAge: text(data.propertyAge, 120) ?? "Not recorded",
        buildType: text(data.buildType, 120) ?? "Not recorded",
        location: text(data.location, 200) ?? "Not recorded",
        requirements: text(data.requirements, 4_000) ?? "Not recorded",
        followUpAnswers,
        evidenceCheck: Array.isArray(assessment.evidenceCheck)
          ? assessment.evidenceCheck.flatMap((item) =>
              text(item, 1_000) ? [text(item, 1_000)!] : [],
            )
          : [],
      },
      estimate,
      history: history.slice(-10).map(({ role, content }) => ({
        role,
        content,
      })),
      question,
    });

    const now = new Date().toISOString();
    const userMessage: CostChallengeMessage = {
      id: crypto.randomUUID(),
      role: "user",
      content: question,
      createdAt: now,
    };
    const assistantMessage: CostChallengeMessage = {
      id: crypto.randomUUID(),
      role: "assistant",
      content: scenario.summary,
      createdAt: now,
      scenario,
    };
    const costChallengeMessages = [
      ...history,
      userMessage,
      assistantMessage,
    ].slice(-40);
    await updateProjectEnquiry(session, project.id, {
      name: project.name,
      projectType: project.projectType,
      location: project.location,
      data: JSON.stringify({ ...data, costChallengeMessages }),
    });

    return Response.json({ messages: [userMessage, assistantMessage] });
  } catch (error) {
    console.error("Unable to challenge the project estimate.", error);
    return Response.json(
      { error: "BuildSimple could not compare that scenario right now." },
      { status: 503 },
    );
  }
}
