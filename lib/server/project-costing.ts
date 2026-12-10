import {
  parseCostEstimate,
  type CostEstimate,
} from "@/lib/cost-estimate";
import {
  AZURE_AI_SCOPE,
  getAzureCredential,
} from "@/lib/server/azure-credential";

type CostingEvidence = {
  brief: {
    projectType: string;
    budget: string;
    timeline: string;
    propertyAge: string;
    buildType: string;
    location: string;
    requirements: string;
  };
  followUpAnswers: { question: string; answer: string }[];
  photoEvidence: { description: string; observation: string }[];
};

type CostingResult = {
  evidenceCheck: string[];
  estimate: CostEstimate;
};

function configuredValue(name: string) {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Missing required configuration: ${name}`);
  }
  return value;
}

async function requestJson(
  accessToken: string,
  systemPrompt: string,
  content: unknown,
  maxCompletionTokens: number,
) {
  const response = await fetch(
    `${configuredValue("AZURE_AI_ENDPOINT").replace(/\/$/, "")}/models/chat/completions?api-version=2024-05-01-preview`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: configuredValue("AZURE_AI_MODEL_DEPLOYMENT"),
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: JSON.stringify(content) },
        ],
        max_completion_tokens: maxCompletionTokens,
        response_format: { type: "json_object" },
      }),
    },
  );

  if (!response.ok) {
    const result = (await response.json().catch(() => null)) as {
      error?: { code?: string };
    } | null;
    console.error("BuildSimple costing request failed.", {
      code: result?.error?.code,
      status: response.status,
    });
    throw new Error("BuildSimple could not prepare the requested cost estimate.");
  }

  const result = (await response.json()) as {
    choices?: { message?: { content?: string } }[];
  };
  const responseContent = result.choices?.[0]?.message?.content;
  if (!responseContent) {
    throw new Error("BuildSimple returned an empty costing response.");
  }

  return JSON.parse(responseContent) as unknown;
}

function parseEvidenceCheck(value: unknown) {
  if (!value || typeof value !== "object") {
    return null;
  }
  const findings = (value as Record<string, unknown>).findings;
  if (
    !Array.isArray(findings) ||
    findings.length < 1 ||
    findings.length > 10 ||
    !findings.every(
      (finding) =>
        typeof finding === "string" &&
        finding.trim().length > 0 &&
        finding.length <= 1_000,
    )
  ) {
    return null;
  }
  return findings.map((finding) => finding.trim());
}

export async function createEvidenceCheckedEstimate(
  evidence: CostingEvidence,
): Promise<CostingResult> {
  const accessToken = await getAzureCredential().getToken(AZURE_AI_SCOPE);
  if (!accessToken) {
    throw new Error("Azure Identity returned no access token.");
  }

  const evidenceResponse = await requestJson(
    accessToken.token,
    "Compare the client's project brief and follow-up answers with the supplied photo descriptions and cautious visual observations before any estimate is prepared. Identify only material contradictions, mismatches, or uncertainties that could affect scope or price. For example, flag a claimed absence of drainage only when a photo observation indicates visible drainage-related pipework. Do not treat a visible feature as proof of hidden construction or service routes. Return JSON with exactly one field, findings, containing 1-10 concise strings. If no material conflict is visible, return one string stating that no clear contradiction was identified and that unseen conditions still require verification.",
    evidence,
    700,
  );
  const evidenceCheck = parseEvidenceCheck(evidenceResponse);
  if (!evidenceCheck) {
    throw new Error("BuildSimple returned an invalid evidence check.");
  }

  const estimateResponse = await requestJson(
    accessToken.token,
    "Create an early simple economy UK home project estimate after considering the supplied evidence check findings. Write descriptions and assumptions in plain English for a homeowner. Preserve every stated requirement and account for material uncertainties without assuming that visible features prove hidden conditions. Return JSON with exactly one field, estimate, containing: basis (plain English early planning guidance), regionAdjustment (use exactly the text Not displayed), items (3 to 20 relevant work packages with a plain English category, short description, and low and high numeric GBP amounts excluding VAT), contingencyPercent (numeric 0 to 30), vatRate (numeric 0 to 20), and assumptions (1 to 12 concise strings). Include relevant design and council fees, preparation work, main building work, services, finishes, outside work, waste, and site running costs without double counting. Never mention local or regional price variations and never present the result as a quotation.",
    { ...evidence, evidenceCheck },
    2_500,
  );
  const estimate =
    estimateResponse && typeof estimateResponse === "object"
      ? parseCostEstimate(
          (estimateResponse as Record<string, unknown>).estimate,
        )
      : null;
  if (!estimate) {
    throw new Error("BuildSimple returned an invalid cost estimate.");
  }

  return { evidenceCheck, estimate };
}
