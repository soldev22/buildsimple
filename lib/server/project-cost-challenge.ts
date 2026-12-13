import type { CostEstimate } from "@/lib/cost-estimate";
import { parseCostChallengeScenario } from "@/lib/cost-challenge";
import {
  AZURE_AI_SCOPE,
  getAzureCredential,
} from "@/lib/server/azure-credential";

type ChallengeInput = {
  project: {
    projectType: string;
    budget: string;
    timeline: string;
    propertyAge: string;
    buildType: string;
    location: string;
    requirements: string;
    followUpAnswers: { question: string; answer: string }[];
    evidenceCheck: string[];
  };
  estimate: CostEstimate;
  history: { role: "user" | "assistant"; content: string }[];
  question: string;
};

function configuredValue(name: string) {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Missing required configuration: ${name}`);
  }
  return value;
}

export async function createCostChallengeScenario(input: ChallengeInput) {
  const accessToken = await getAzureCredential().getToken(AZURE_AI_SCOPE);
  if (!accessToken) {
    throw new Error("Azure Identity returned no access token.");
  }
  const token = accessToken.token;

  const allowedItems = input.estimate.items.map((item, itemIndex) => ({
    itemIndex,
    category: item.category,
    description: item.description,
  }));
  const systemPrompt =
    `You help a UK homeowner challenge an early building-project estimate through preview-only what-if scenarios. Never alter the saved baseline. Allowed work-package rows are exactly: ${JSON.stringify(allowedItems)}. Return JSON with exactly: summary (concise non-empty string), adjustments (array of changed rows, each with itemIndex and category copied exactly from one allowed row, numeric low, numeric high, and non-empty rationale), warnings (array of strings), and assumptions (array of strings). A category may occur more than once, so itemIndex is required and identifies the exact row. Use JSON numbers without currency symbols or separators for low and high. If the user proposes removing accessibility, fire safety, structural, energy, planning, building-control, or other potentially required work, do not state that it can simply be omitted. Explain that applicability depends on the approved design, use, jurisdiction, and professional or authority confirmation; model the saving only as a conditional scenario when reasonable. Preserve explicit client requirements unless the user clearly asks to compare changing one. Do not provide legal advice or claim compliance. If no defensible numeric change can be made, return an empty adjustments array and explain why. Return valid JSON only.`;

  async function requestScenario(regenerationInstruction?: string) {
    const response = await fetch(
      `${configuredValue("AZURE_AI_ENDPOINT").replace(/\/$/, "")}/models/chat/completions?api-version=2024-05-01-preview`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: configuredValue("AZURE_AI_MODEL_DEPLOYMENT"),
          messages: [
            {
              role: "system",
              content: regenerationInstruction
                ? `${systemPrompt}\n${regenerationInstruction}`
                : systemPrompt,
            },
            {
              role: "user",
              content: JSON.stringify(input),
            },
          ],
          max_completion_tokens: 2_500,
          response_format: { type: "json_object" },
        }),
      },
    );

    if (!response.ok) {
      const result = (await response.json().catch(() => null)) as {
        error?: { code?: string };
      } | null;
      console.error("BuildSimple cost challenge failed.", {
        code: result?.error?.code,
        status: response.status,
      });
      throw new Error("BuildSimple could not compare that cost scenario.");
    }

    const result = (await response.json()) as {
      choices?: {
        finish_reason?: string;
        message?: { content?: string };
      }[];
    };
    const content = result.choices?.[0]?.message?.content;
    if (!content) {
      console.error("BuildSimple returned an empty cost comparison.", {
        finishReason: result.choices?.[0]?.finish_reason,
      });
      throw new Error("BuildSimple returned an empty cost comparison.");
    }
    try {
      return JSON.parse(content) as unknown;
    } catch (error) {
      console.error("BuildSimple returned invalid cost comparison JSON.", {
        finishReason: result.choices?.[0]?.finish_reason,
        message: error instanceof Error ? error.message : String(error),
      });
      return null;
    }
  }

  let responseValue = await requestScenario();
  let scenario = parseCostChallengeScenario(
    responseValue,
    input.estimate,
  );
  if (!scenario) {
    responseValue = await requestScenario(
      "The previous response failed validation. Regenerate the complete object with all four top-level fields, an exact allowed itemIndex/category pair for every adjustment, numeric low/high values, and string arrays for warnings and assumptions.",
    );
    scenario = parseCostChallengeScenario(responseValue, input.estimate);
  }
  if (!scenario) {
    const candidate =
      responseValue && typeof responseValue === "object"
        ? (responseValue as Record<string, unknown>)
        : null;
    console.error("BuildSimple returned an invalid cost comparison.", {
      adjustmentCategories: Array.isArray(candidate?.adjustments)
        ? candidate.adjustments.map((adjustment) =>
            adjustment && typeof adjustment === "object"
              ? (adjustment as Record<string, unknown>).category
              : null,
          )
        : null,
      allowedItems,
      topLevelKeys: candidate ? Object.keys(candidate) : [],
    });
    throw new Error("BuildSimple returned an invalid cost comparison.");
  }
  return scenario;
}
