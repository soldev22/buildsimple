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

  const response = await fetch(
    `${configuredValue("AZURE_AI_ENDPOINT").replace(/\/$/, "")}/models/chat/completions?api-version=2024-05-01-preview`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: configuredValue("AZURE_AI_MODEL_DEPLOYMENT"),
        messages: [
          {
            role: "system",
            content:
              "You help a UK homeowner challenge an early building-project estimate through preview-only what-if scenarios. Never alter the saved baseline. Use only exact baseline category names. Return JSON with exactly: summary (concise answer), adjustments (array of categories whose costs change, each with category, numeric low, numeric high, and rationale), warnings (array), and assumptions (array). If the user proposes removing accessibility, fire safety, structural, energy, planning, building-control, or other potentially required work, do not state that it can simply be omitted. Explain that applicability depends on the approved design, use, jurisdiction, and professional or authority confirmation; model the saving only as a conditional scenario when reasonable. Preserve explicit client requirements unless the user clearly asks to compare changing one. Do not provide legal advice or claim compliance. If no defensible numeric change can be made, return an empty adjustments array and explain why.",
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
    choices?: { message?: { content?: string } }[];
  };
  const content = result.choices?.[0]?.message?.content;
  if (!content) {
    throw new Error("BuildSimple returned an empty cost comparison.");
  }

  const scenario = parseCostChallengeScenario(
    JSON.parse(content),
    input.estimate,
  );
  if (!scenario) {
    throw new Error("BuildSimple returned an invalid cost comparison.");
  }
  return scenario;
}
