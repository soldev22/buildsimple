import {
  parseCostEstimate,
  type CostEstimate,
} from "@/lib/cost-estimate";
import {
  validatePricingPhotoMeasurements,
  type PhotoMeasurementEvidence,
} from "@/lib/project-pricing";
import {
  describeProjectSpaces,
  type ProjectSpace,
} from "@/lib/project-spaces";
import { listVerifiedCostRecords } from "./cost-record-store";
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
  photoEvidence: {
    originalName: string;
    description: string;
    observation: string;
  }[];
  measurementEvidence: PhotoMeasurementEvidence[];
  projectSpaces: ProjectSpace[];
  tenantId: string;
};

type CostingResult = {
  evidenceCheck: string[];
  estimate: CostEstimate | null;
  estimateNotice: {
    reason: string;
    nextSteps: string[];
  } | null;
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
  stage: "evidence" | "estimate",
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
          {
            role: "system",
            content: `${systemPrompt}\nReturn valid json only.`,
          },
          { role: "user", content: JSON.stringify(content) },
        ],
        max_completion_tokens: maxCompletionTokens,
        response_format: { type: "json_object" },
      }),
    },
  );

  if (!response.ok) {
    const result = (await response.json().catch(() => null)) as {
      error?: { code?: string; message?: string };
    } | null;
    console.error("BuildSimple costing request failed.", {
      stage,
      code: result?.error?.code,
      message: result?.error?.message,
      status: response.status,
    });
    throw new Error("BuildSimple could not prepare the requested cost estimate.");
  }

  const result = (await response.json()) as {
    choices?: {
      finish_reason?: string;
      message?: { content?: string };
    }[];
  };
  const responseContent = result.choices?.[0]?.message?.content;
  if (!responseContent) {
    console.error("BuildSimple returned an empty costing response.", {
      finishReason: result.choices?.[0]?.finish_reason,
      stage,
    });
    throw new Error("BuildSimple returned an empty costing response.");
  }

  try {
    return JSON.parse(responseContent) as unknown;
  } catch (error) {
    console.error("BuildSimple returned invalid costing JSON.", {
      finishReason: result.choices?.[0]?.finish_reason,
      message: error instanceof Error ? error.message : String(error),
      stage,
    });
    throw new Error("BuildSimple returned an invalid costing response.");
  }
}

function parseEvidenceCheck(value: unknown) {
  if (!value || typeof value !== "object") {
    return null;
  }
  const candidate = value as Record<string, unknown>;
  const findings = candidate.findings;
  const pricingMode = candidate.pricingMode;
  const canEstimate = candidate.canEstimate;
  const reason = candidate.reason;
  const nextSteps = candidate.nextSteps;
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
  if (
    pricingMode !== "project-specific" &&
    pricingMode !== "public-reference"
  ) {
    return null;
  }
  if (
    typeof canEstimate !== "boolean" ||
    (canEstimate === false &&
      (typeof reason !== "string" ||
        !reason.trim() ||
        reason.length > 1_000 ||
        !Array.isArray(nextSteps) ||
        nextSteps.length < 1 ||
        nextSteps.length > 6 ||
        !nextSteps.every(
          (step) =>
            typeof step === "string" &&
            step.trim().length > 0 &&
            step.length <= 500,
        )))
  ) {
    return null;
  }
  return {
    findings: findings.map((finding) => finding.trim()),
    pricingMode,
    canEstimate,
    estimateNotice: canEstimate
      ? null
      : {
          reason: (reason as string).trim(),
          nextSteps: (nextSteps as string[]).map((step) => step.trim()),
        },
  };
}

export async function createEvidenceCheckedEstimate(
  evidence: CostingEvidence,
): Promise<CostingResult> {
  const measurementError = validatePricingPhotoMeasurements(
    evidence.measurementEvidence,
    evidence.photoEvidence.map((photo) => photo.originalName),
  );
  if (measurementError) {
    throw new Error(measurementError);
  }
  let verifiedRates: Awaited<ReturnType<typeof listVerifiedCostRecords>> = [];
  try {
    verifiedRates = await listVerifiedCostRecords(
      evidence.tenantId,
      evidence.brief.projectType,
    );
  } catch (error) {
    console.error("BuildSimple verified rate lookup unavailable; using public-reference guidance.", {
      message: error instanceof Error ? error.message : String(error),
    });
  }
  const accessToken = await getAzureCredential().getToken(AZURE_AI_SCOPE);
  if (!accessToken) {
    throw new Error("Azure Identity returned no access token.");
  }

  const modelEvidence = {
    ...evidence,
    projectSpaces: describeProjectSpaces(evidence.projectSpaces),
  };
  const evidencePrompt =
    "Review the client's brief, answers, image observations, calibrated dimensions, and projectSpaces before pricing. projectSpaces lists each room or area with client-measured length, width, and height in metres, calculated floor area, gross wall area before openings, volume, and fixture counts such as sockets, lights, switches, radiators, windows, and doors. Identify material contradictions, missing scope information, or visual limitations. Every supplied image must already have a known reference dimension and at least one measured item. Set pricingMode to project-specific or public-reference. Set canEstimate to false only when an honest price or useful broad budget range cannot be formed without more information. When false, provide a short reason and 1-6 nextSteps telling the homeowner exactly what to add or arrange, such as floor dimensions, clear photos, a measured plan, structural information, service locations, design detail, finish specification, or professional inspection. Return exactly pricingMode, canEstimate, reason, nextSteps, and findings with 1-10 strings. When canEstimate is true, reason may be an empty string and nextSteps an empty array.";
  let evidenceCheck = parseEvidenceCheck(
    await requestJson(
      accessToken.token,
      evidencePrompt,
      modelEvidence,
      700,
      "evidence",
    ),
  );
  if (!evidenceCheck) {
    evidenceCheck = parseEvidenceCheck(
      await requestJson(
        accessToken.token,
        `${evidencePrompt}\nThe previous response did not match the required shape. Regenerate it with every required field and no additional fields.`,
        modelEvidence,
        700,
        "evidence",
      ),
    );
  }
  if (!evidenceCheck) {
    throw new Error("BuildSimple returned an invalid evidence check.");
  }
  if (!evidenceCheck.canEstimate) {
    return {
      evidenceCheck: evidenceCheck.findings,
      estimate: null,
      estimateNotice: evidenceCheck.estimateNotice,
    };
  }

  const estimatePrompt =
    "Create an early UK home project estimate after considering the supplied evidence check. Use only matching verifiedRates for rate evidence; never use draft rates or invent a rate source. If verifiedRates are unavailable, use conservative generic public-reference guidance and set pricingMode to public-reference with low confidence. Break the job into a detailed task list and provide each task labour duration in days rounded to the nearest 0.1 day, never below 0.1. Identify material requirements, calculate quantities from projectSpaces floor, wall, and volume figures and supplied calibrated dimensions where possible, price electrical, heating, joinery, and sanitaryware work from the projectSpaces fixture counts, state unit and rounded whole purchasable order quantity. Separate every work-package item into costType labour, materials, or other. Return exactly one field estimate with basis, regionAdjustment exactly Not displayed, pricingMode, pricingConfidence, items (3 to 20 with category, description, costType, low, high GBP excluding VAT), tasks (1 to 50 with description and labourDays), materials (0 to 100 with name, quantity, unit, orderQuantity), pricingSourceRecordIds (0 to 20 IDs actually used from verifiedRates), contingencyPercent, vatRate, and assumptions. For public-reference mode clearly label generic public-reference guidance and never invent a source citation. Include relevant design and council fees, preparation, main work, services, finishes, outside work, waste, and site running costs without double counting. Never present the result as a quotation.";
  const estimateInput = {
    ...modelEvidence,
    evidenceCheck: evidenceCheck.findings,
    pricingMode: evidenceCheck.pricingMode,
    verifiedRates,
  };
  let estimateResponse = await requestJson(
    accessToken.token,
    estimatePrompt,
    estimateInput,
    3_500,
    "estimate",
  );
  let estimate =
    estimateResponse && typeof estimateResponse === "object"
      ? parseCostEstimate(
          (estimateResponse as Record<string, unknown>).estimate,
        )
      : null;
  if (!estimate) {
    estimateResponse = await requestJson(
      accessToken.token,
      `${estimatePrompt}\nThe previous response did not pass validation. Regenerate the complete estimate with every required field, valid numeric ranges, and no additional top-level fields.`,
      estimateInput,
      3_500,
      "estimate",
    );
    estimate =
      estimateResponse && typeof estimateResponse === "object"
        ? parseCostEstimate(
            (estimateResponse as Record<string, unknown>).estimate,
          )
        : null;
  }
  if (!estimate) {
    const rawEstimate =
      estimateResponse && typeof estimateResponse === "object"
        ? (estimateResponse as Record<string, unknown>).estimate
        : null;
    console.error("BuildSimple returned an invalid cost estimate.", {
      topLevelKeys:
        estimateResponse && typeof estimateResponse === "object"
          ? Object.keys(estimateResponse as Record<string, unknown>)
          : [],
      estimateKeys:
        rawEstimate && typeof rawEstimate === "object"
          ? Object.keys(rawEstimate as Record<string, unknown>)
          : [],
    });
    throw new Error("BuildSimple returned an invalid cost estimate.");
  }
  const verifiedRateIds = new Set(
    verifiedRates.map((record) => record.recordId),
  );
  if (
    estimate.pricingSourceRecordIds.some(
      (recordId) => !verifiedRateIds.has(recordId),
    )
  ) {
    throw new Error(
      "BuildSimple returned a pricing source that was not in the verified cost library.",
    );
  }
  estimate.pricingSources = verifiedRates
    .filter((record) =>
      estimate.pricingSourceRecordIds.includes(record.recordId),
    )
    .flatMap((record) =>
      record.sourceName && record.sourceReference && record.effectiveFrom
        ? [
            {
              recordId: record.recordId,
              sourceName: record.sourceName,
              sourceReference: record.sourceReference,
              effectiveFrom: record.effectiveFrom,
            },
          ]
        : [],
    );

  return {
    evidenceCheck: evidenceCheck.findings,
    estimate,
    estimateNotice: null,
  };
}
