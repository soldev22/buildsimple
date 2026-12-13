import {
  AZURE_AI_SCOPE,
  getAzureCredential,
} from "@/lib/server/azure-credential";
import { saveProjectEnquiry } from "@/lib/server/project-store";
import { requireDimensionSession } from "@/lib/server/dimension-auth";
import { createEnquiryReport } from "@/lib/server/enquiry-report";
import {
  createPhotoReadUrl,
  downloadPhoto,
  isOwnedProjectPhotoBlob,
  uploadProjectReport,
} from "@/lib/server/enquiry-storage";
import {
  parseCostEstimate,
  type CostEstimate,
} from "@/lib/cost-estimate";
import { createEvidenceCheckedEstimate } from "@/lib/server/project-costing";
import {
  parsePhotoMeasurementEvidence,
  validatePricingPhotoMeasurements,
  type PhotoMeasurementEvidence,
} from "@/lib/project-pricing";
import sharp from "sharp";
import { annotateReportImage } from "@/lib/server/photo-annotation";
import {
  parseProjectSpaces,
  totalFloorAreaM2,
  type ProjectSpace,
} from "@/lib/project-spaces";

type FollowUpAnswer = {
  question: string;
  answer: string;
};

type ProjectAssessment = {
  summary: string;
  feasibility: string;
  risks: string[];
  recommendations: string[];
  estimate: CostEstimate | null;
  evidenceCheck: string[];
  estimateNotice: {
    reason: string;
    nextSteps: string[];
  } | null;
};

type PhotoReference = {
  blobName: string;
  originalName: string;
  contentType: string;
  description: string;
};

type ReviewedPhoto = PhotoReference & {
  reportImage: Uint8Array;
  observation: string;
  secureUrl: string;
};

type Enquiry = {
  projectType: string;
  budget: string;
  timeline: string;
  propertyAge: string;
  buildType: string;
  location: string;
  requirements: string;
  contact: string;
  phone: string;
  addressLine: string;
  townOrCity: string;
  postcode: string;
  projectFloorAreaM2: number | null;
  projectSpaces: ProjectSpace[];
  additionalInformation: string;
  followUpAnswers: FollowUpAnswer[];
  assessment: ProjectAssessment;
  includeCostEstimate: boolean;
  imageDecision: "none" | "included";
  photos: PhotoReference[];
  measurementEvidence: PhotoMeasurementEvidence[];
  confirmed: true;
};

type CompletedEnquiry = Omit<Enquiry, "photos"> & {
  photos: ReviewedPhoto[];
};

const maximumTextLength = 2_000;
const supportedPhotoTypes = new Set([
  "image/heic",
  "image/heif",
  "image/jpeg",
  "image/png",
  "image/webp",
]);

function isText(value: unknown, maximumLength = maximumTextLength): value is string {
  return (
    typeof value === "string" &&
    value.trim().length > 0 &&
    value.length <= maximumLength
  );
}

function isStringArray(value: unknown): value is string[] {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.length <= 10 &&
    value.every((item) => isText(item))
  );
}

function parseEnquiry(value: unknown): Enquiry | null {
  if (!value || typeof value !== "object") {
    return null;
  }

  const candidate = value as Record<string, unknown>;
  const assessment = candidate.assessment as Record<string, unknown> | undefined;
  const estimate = parseCostEstimate(assessment?.estimate);
  const projectSpaces = parseProjectSpaces(candidate.projectSpaces);
  const projectFloorAreaM2 =
    projectSpaces && projectSpaces.length > 0
      ? totalFloorAreaM2(projectSpaces)
      : candidate.projectFloorAreaM2 === null ||
          typeof candidate.projectFloorAreaM2 === "undefined"
        ? null
        : candidate.projectFloorAreaM2;

  if (
    !projectSpaces ||
    !isText(candidate.projectType) ||
    !isText(candidate.budget) ||
    !isText(candidate.timeline) ||
    !isText(candidate.propertyAge) ||
    !isText(candidate.buildType) ||
    !isText(candidate.location) ||
    !isText(candidate.requirements, 4_000) ||
    !isText(candidate.contact) ||
    !isText(candidate.phone, 40) ||
    !isText(candidate.addressLine, 200) ||
    !isText(candidate.townOrCity, 120) ||
    !isText(candidate.postcode, 20) ||
    (projectFloorAreaM2 !== null &&
      (typeof projectFloorAreaM2 !== "number" ||
        !Number.isFinite(projectFloorAreaM2) ||
        projectFloorAreaM2 <= 0 ||
        projectFloorAreaM2 > 100_000)) ||
    typeof candidate.additionalInformation !== "string" ||
    candidate.additionalInformation.length > 4_000 ||
    (candidate.imageDecision !== "none" &&
      candidate.imageDecision !== "included") ||
    candidate.confirmed !== true ||
    typeof candidate.includeCostEstimate !== "boolean" ||
    !Array.isArray(candidate.followUpAnswers) ||
    candidate.followUpAnswers.length > 12 ||
    !Array.isArray(candidate.photos) ||
    !Array.isArray(candidate.measurementEvidence) ||
    !assessment ||
    !isText(assessment.summary, 4_000) ||
    !isText(assessment.feasibility, 4_000) ||
    !isStringArray(assessment.risks) ||
    !isStringArray(assessment.recommendations) ||
    (assessment.estimate !== null &&
      typeof assessment.estimate !== "undefined" &&
      !estimate)
  ) {
    return null;
  }

  const followUpAnswers: FollowUpAnswer[] = [];
  const photos: PhotoReference[] = [];
  const parsedMeasurementEvidence = parsePhotoMeasurementEvidence(
    candidate.measurementEvidence,
  );
  const measurementEvidence: PhotoMeasurementEvidence[] = [];

  for (const item of candidate.followUpAnswers) {
    if (!item || typeof item !== "object") {
      return null;
    }

    const answer = item as Record<string, unknown>;
    if (!isText(answer.question, 1_000) || !isText(answer.answer, 4_000)) {
      return null;
    }

    followUpAnswers.push({
      question: answer.question.trim(),
      answer: answer.answer.trim(),
    });
  }

  for (const item of candidate.photos) {
    if (!item || typeof item !== "object") {
      return null;
    }

    const photo = item as Record<string, unknown>;
    if (
      typeof photo.blobName !== "string" ||
      !/^project-photos\/(?:[0-9a-f]{32}\/)?[0-9a-f-]{36}\/[\w.-]+$/i.test(
        photo.blobName,
      ) ||
      !isText(photo.originalName, 255) ||
      typeof photo.contentType !== "string" ||
      !supportedPhotoTypes.has(photo.contentType) ||
      !isText(photo.description)
    ) {
      return null;
    }
    photos.push({
      blobName: photo.blobName,
      originalName: photo.originalName.trim(),
      contentType: photo.contentType,
      description: photo.description.trim(),
    });
  }
  if (photos.length > 0) {
    const measurementError = validatePricingPhotoMeasurements(
      candidate.measurementEvidence,
      photos.map((photo) => photo.originalName),
    );
    if (measurementError) {
      return null;
    }
    if (!parsedMeasurementEvidence) {
      return null;
    }
    measurementEvidence.push(...parsedMeasurementEvidence);
  }
  if (
    (candidate.imageDecision === "none" && photos.length > 0) ||
    (candidate.imageDecision === "included" && photos.length === 0)
  ) {
    return null;
  }

  return {
    projectType: candidate.projectType.trim(),
    budget: candidate.budget.trim(),
    timeline: candidate.timeline.trim(),
    propertyAge: candidate.propertyAge.trim(),
    buildType: candidate.buildType.trim(),
    location: candidate.location.trim(),
    requirements: candidate.requirements.trim(),
    contact: candidate.contact.trim(),
    phone: candidate.phone.trim(),
    addressLine: candidate.addressLine.trim(),
    townOrCity: candidate.townOrCity.trim(),
    postcode: candidate.postcode.trim().toUpperCase(),
    projectFloorAreaM2,
    projectSpaces,
    additionalInformation: candidate.additionalInformation.trim(),
    imageDecision: candidate.imageDecision,
    followUpAnswers,
    photos,
    measurementEvidence,
    assessment: {
      summary: assessment.summary.trim(),
      feasibility: assessment.feasibility.trim(),
      risks: assessment.risks.map((item) => item.trim()),
      recommendations: assessment.recommendations.map((item) => item.trim()),
      estimate,
      evidenceCheck: [],
      estimateNotice: null,
    },
    includeCostEstimate: candidate.includeCostEstimate,
    confirmed: true,
  };
}

function configuredValue(name: string) {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Missing required configuration: ${name}`);
  }
  return value;
}

function replyAddress(contact: string) {
  return contact.match(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i)?.[0];
}

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

export function formatEnquiryText(enquiry: CompletedEnquiry) {
  const followUps = enquiry.followUpAnswers
    .map(
      ({ question, answer }, index) =>
        `${index + 1}. ${question}\nAnswer: ${answer}`,
    )
    .join("\n\n");
  const photos = enquiry.photos
    .map(
      (photo, index) =>
        `${index + 1}. ${photo.originalName}\nClient description: ${photo.description}\nBuildSimple observation: ${photo.observation}\nSecure link: ${photo.secureUrl}`,
    )
    .join("\n\n");

  return [
    "A new BuildSimple project enquiry has been confirmed.",
    "",
    "PROJECT BRIEF",
    `Project type: ${enquiry.projectType}`,
    `Budget: ${enquiry.budget}`,
    `Timeline: ${enquiry.timeline}`,
    `Location: ${enquiry.location}`,
    `Requirements: ${enquiry.requirements}`,
    `Contact details: ${enquiry.contact}`,
    "",
    "FOLLOW-UP DETAILS",
    followUps || "Nothing provided",
    "",
    "ANY OTHER INFORMATION",
    enquiry.additionalInformation || "Nothing provided",
    "",
    "PROJECT PHOTOS",
    photos || "Nothing provided",
    "",
    "FINAL BUILDSIMPLE ASSESSMENT",
    `Summary: ${enquiry.assessment.summary}`,
    "",
    `Feasibility: ${enquiry.assessment.feasibility}`,
    "",
    "Risks:",
    ...enquiry.assessment.risks.map((risk) => `- ${risk}`),
    "",
    "Recommendations:",
    ...enquiry.assessment.recommendations.map(
      (recommendation) => `- ${recommendation}`,
    ),
  ].join("\n");
}

export function formatEnquiryHtml(enquiry: CompletedEnquiry) {
  const contactEmail = replyAddress(enquiry.contact);
  const details = [
    ["Project type", enquiry.projectType],
    ["Budget", enquiry.budget],
    ["Timeline", enquiry.timeline],
    ["Location", enquiry.location],
  ];
  const detailRows = [details.slice(0, 2), details.slice(2, 4)]
    .map(
      (row) => `
        <tr>
          ${row
            .map(
              ([label, value], index) => `
                <td style="padding: 0 ${index === 0 ? "8px" : "0"} 16px ${index === 1 ? "8px" : "0"}; width: 50%; vertical-align: top;">
                  <div style="background: #f8fafc; border: 1px solid #dbeafe; border-radius: 12px; padding: 14px 16px;">
                    <div style="color: #2563eb; font-size: 11px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase;">${escapeHtml(label)}</div>
                    <div style="color: #0f172a; font-size: 16px; font-weight: 600; line-height: 1.5; margin-top: 4px;">${escapeHtml(value)}</div>
                  </div>
                </td>`,
            )
            .join("")}
        </tr>`,
    )
    .join("");
  const followUps = enquiry.followUpAnswers
    .map(
      ({ question, answer }, index) => `
        <div style="border-left: 4px solid #2563eb; margin-bottom: 16px; padding: 2px 0 2px 16px;">
          <div style="color: #1e3a8a; font-size: 13px; font-weight: 700; line-height: 1.5;">${index + 1}. ${escapeHtml(question)}</div>
          <div style="color: #334155; font-size: 15px; line-height: 1.7; margin-top: 5px;">${escapeHtml(answer)}</div>
        </div>`,
    )
    .join("");
  const photos = enquiry.photos
    .map(
      (photo, index) => `
        <div style="border: 1px solid #dbeafe; border-radius: 14px; margin-bottom: 18px; overflow: hidden;">
          <a href="${escapeHtml(photo.secureUrl)}" style="display: block; text-decoration: none;">
            <img src="${escapeHtml(photo.secureUrl)}" alt="${escapeHtml(photo.description)}" style="display: block; height: auto; max-height: 420px; object-fit: cover; width: 100%;">
          </a>
          <div style="padding: 16px 18px;">
            <div style="color: #1d4ed8; font-size: 12px; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase;">Photo ${index + 1}</div>
            <div style="color: #0f172a; font-size: 15px; font-weight: 700; line-height: 1.6; margin-top: 5px;">${escapeHtml(photo.description)}</div>
            <div style="color: #475569; font-size: 14px; line-height: 1.7; margin-top: 8px;"><strong>BuildSimple observation:</strong> ${escapeHtml(photo.observation)}</div>
            <a href="${escapeHtml(photo.secureUrl)}" style="color: #1d4ed8; display: inline-block; font-size: 13px; font-weight: 700; margin-top: 10px;">Open full-size photo</a>
          </div>
        </div>`,
    )
    .join("");
  const list = (items: string[], color: string) =>
    items
      .map(
        (item) => `
          <li style="color: #334155; font-size: 15px; line-height: 1.7; margin-bottom: 8px; padding-left: 4px;">
            <span style="color: ${color};">${escapeHtml(item)}</span>
          </li>`,
      )
      .join("");

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>New BuildSimple project enquiry</title>
  </head>
  <body style="background: #f1f5f9; margin: 0; padding: 0; font-family: Arial, Helvetica, sans-serif;">
    <div style="display: none; max-height: 0; overflow: hidden; opacity: 0;">
      New ${escapeHtml(enquiry.projectType)} project enquiry in ${escapeHtml(enquiry.location)}.
    </div>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background: #f1f5f9;">
      <tr>
        <td align="center" style="padding: 24px 12px;">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background: #ffffff; border-radius: 20px; box-shadow: 0 10px 30px rgba(15, 23, 42, 0.08); max-width: 680px; overflow: hidden;">
            <tr>
              <td style="background: #1d4ed8; padding: 28px 32px;">
                <div style="color: #bfdbfe; font-size: 12px; font-weight: 700; letter-spacing: 0.12em; text-transform: uppercase;">New project enquiry</div>
                <div style="color: #ffffff; font-size: 28px; font-weight: 700; line-height: 1.25; margin-top: 8px;">BuildSimple</div>
                <div style="color: #dbeafe; font-size: 16px; line-height: 1.6; margin-top: 6px;">${escapeHtml(enquiry.projectType)} in ${escapeHtml(enquiry.location)}</div>
              </td>
            </tr>
            <tr>
              <td style="padding: 28px 32px 8px;">
                <div style="background: #eff6ff; border: 1px solid #bfdbfe; border-radius: 14px; padding: 18px;">
                  <div style="color: #1d4ed8; font-size: 11px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase;">Client contact</div>
                  <div style="color: #0f172a; font-size: 17px; font-weight: 600; line-height: 1.6; margin-top: 5px;">${escapeHtml(enquiry.contact)}</div>
                  ${
                    contactEmail
                      ? `<a href="mailto:${escapeHtml(contactEmail)}" style="background: #1d4ed8; border-radius: 999px; color: #ffffff; display: inline-block; font-size: 14px; font-weight: 700; margin-top: 12px; padding: 10px 18px; text-decoration: none;">Reply to client</a>`
                      : ""
                  }
                </div>
              </td>
            </tr>
            <tr>
              <td style="padding: 20px 32px 8px;">
                <h2 style="color: #0f172a; font-size: 20px; margin: 0 0 16px;">Project overview</h2>
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0">${detailRows}</table>
                <div style="margin-top: 4px;">
                  <div style="color: #64748b; font-size: 12px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase;">Requirements</div>
                  <div style="color: #334155; font-size: 15px; line-height: 1.7; margin-top: 6px;">${escapeHtml(enquiry.requirements)}</div>
                </div>
              </td>
            </tr>
            ${
              photos
                ? `<tr>
              <td style="padding: 24px 32px 8px;">
                <h2 style="color: #0f172a; font-size: 20px; margin: 0 0 16px;">Project photos</h2>
                ${photos}
                <p style="color: #64748b; font-size: 12px; line-height: 1.6; margin: 4px 0 0;">Private photo links expire after 7 days.</p>
              </td>
            </tr>`
                : ""
            }
            <tr>
              <td style="padding: 24px 32px 8px;">
                <h2 style="color: #0f172a; font-size: 20px; margin: 0 0 16px;">Clarification details</h2>
                ${followUps || '<p style="color: #64748b; font-size: 15px;">Nothing provided</p>'}
              </td>
            </tr>
            <tr>
              <td style="padding: 20px 32px 8px;">
                <div style="background: #fffbeb; border: 1px solid #fde68a; border-radius: 14px; padding: 18px;">
                  <div style="color: #92400e; font-size: 12px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase;">Other information</div>
                  <div style="color: #78350f; font-size: 15px; line-height: 1.7; margin-top: 6px;">${escapeHtml(enquiry.additionalInformation || "Nothing provided")}</div>
                </div>
              </td>
            </tr>
            <tr>
              <td style="padding: 28px 32px 8px;">
                <div style="border-top: 1px solid #e2e8f0; padding-top: 28px;">
                  <div style="color: #2563eb; font-size: 12px; font-weight: 700; letter-spacing: 0.1em; text-transform: uppercase;">BuildSimple assessment</div>
                  <h2 style="color: #0f172a; font-size: 22px; line-height: 1.4; margin: 8px 0 10px;">${escapeHtml(enquiry.assessment.summary)}</h2>
                  <p style="color: #475569; font-size: 15px; line-height: 1.75; margin: 0;">${escapeHtml(enquiry.assessment.feasibility)}</p>
                </div>
              </td>
            </tr>
            <tr>
              <td style="padding: 24px 32px 8px;">
                <h3 style="color: #991b1b; font-size: 17px; margin: 0 0 10px;">Risks to consider</h3>
                <ul style="margin: 0; padding-left: 20px;">${list(enquiry.assessment.risks, "#334155")}</ul>
              </td>
            </tr>
            <tr>
              <td style="padding: 20px 32px 32px;">
                <h3 style="color: #166534; font-size: 17px; margin: 0 0 10px;">Recommended next steps</h3>
                <ul style="margin: 0; padding-left: 20px;">${list(enquiry.assessment.recommendations, "#334155")}</ul>
              </td>
            </tr>
            <tr>
              <td style="background: #0f172a; padding: 20px 32px; text-align: center;">
                <div style="color: #ffffff; font-size: 14px; font-weight: 700;">BuildSimple</div>
                <div style="color: #94a3b8; font-size: 12px; line-height: 1.6; margin-top: 4px;">Confirmed project enquiry submitted through BuildSimple.</div>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

async function reviewPhoto(
  photo: PhotoReference,
  accessToken: string,
): Promise<ReviewedPhoto> {
  const original = await downloadPhoto(photo.blobName);
  const jpeg = await sharp(original)
    .rotate()
    .resize(1_600, 1_600, {
      fit: "inside",
      withoutEnlargement: true,
    })
    .jpeg({ quality: 82 })
    .toBuffer();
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
            content:
              "You review photos supplied with an early UK building-project enquiry. In no more than three concise sentences, describe only visible features relevant to a builder, note visible conditions that may deserve professional inspection, and relate the image to the client's description. Do not diagnose hidden defects or claim certainty.",
          },
          {
            role: "user",
            content: [
              {
                type: "text",
                text: `Client description: ${photo.description}`,
              },
              {
                type: "image_url",
                image_url: {
                  url: `data:image/jpeg;base64,${jpeg.toString("base64")}`,
                },
              },
            ],
          },
        ],
        max_completion_tokens: 300,
      }),
    },
  );

  if (!response.ok) {
    const result = (await response.json().catch(() => null)) as {
      error?: { code?: string };
    } | null;
    console.error("BuildSimple photo review failed.", {
      code: result?.error?.code,
      status: response.status,
    });
    throw new Error("BuildSimple could not review an uploaded photo.");
  }

  const result = (await response.json()) as {
    choices?: { message?: { content?: string } }[];
  };
  const observation = result.choices?.[0]?.message?.content?.trim();
  if (!observation) {
    throw new Error("BuildSimple returned an empty photo review.");
  }

  return {
    ...photo,
    reportImage: jpeg,
    observation,
    secureUrl: await createPhotoReadUrl(photo.blobName),
  };
}

async function reviewPhotos(photos: PhotoReference[]) {
  if (photos.length === 0) {
    return [];
  }

  const accessToken = await getAzureCredential().getToken(AZURE_AI_SCOPE);
  if (!accessToken) {
    throw new Error("Azure Identity returned no access token.");
  }

  const reviewed: ReviewedPhoto[] = [];
  for (let index = 0; index < photos.length; index += 3) {
    reviewed.push(
      ...(await Promise.all(
        photos
          .slice(index, index + 3)
          .map((photo) => reviewPhoto(photo, accessToken.token)),
      )),
    );
  }
  return reviewed;
}

export async function POST(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin) {
    return Response.json({ error: "The enquiry request is not allowed." }, { status: 403 });
  }
  const session = await requireDimensionSession();
  if (!session?.subject) {
    return Response.json(
      { error: "Sign in securely before saving a project." },
      { status: 401 },
    );
  }
  const authenticatedSubject = session.subject;

  let enquiry: Enquiry | null;
  try {
    enquiry = parseEnquiry(await request.json());
  } catch (error) {
    console.error("Unable to parse the project enquiry.", error);
    return Response.json({ error: "The enquiry is invalid." }, { status: 400 });
  }

  if (!enquiry) {
    return Response.json({ error: "The enquiry is invalid." }, { status: 400 });
  }
  if (enquiry.includeCostEstimate && enquiry.projectSpaces.length === 0) {
    return Response.json(
      {
        error:
          "Add at least one space with its length, width, and height before requesting a cost estimate.",
      },
      { status: 400 },
    );
  }
  if (
    enquiry.photos.some(
      (photo) => !isOwnedProjectPhotoBlob(photo.blobName, authenticatedSubject),
    )
  ) {
    return Response.json(
      { error: "One or more uploaded photos do not belong to this session." },
      { status: 403 },
    );
  }

  let saveStage = "reviewing project photos";
  try {
    let completedEnquiry: CompletedEnquiry = {
      ...enquiry,
      contact: `${enquiry.contact} <${session.email}>`,
      photos: await reviewPhotos(enquiry.photos),
    };
    if (enquiry.includeCostEstimate) {
      saveStage =
        "checking the project details against the photos and preparing the cost estimate";
      const costing = await createEvidenceCheckedEstimate({
        brief: {
          projectType: enquiry.projectType,
          budget: enquiry.budget,
          timeline: enquiry.timeline,
          propertyAge: enquiry.propertyAge,
          buildType: enquiry.buildType,
          location: enquiry.location,
          requirements: enquiry.requirements,
        },
        followUpAnswers: enquiry.followUpAnswers,
        photoEvidence: completedEnquiry.photos.map((photo) => ({
          originalName: photo.originalName,
          description: photo.description,
          observation: photo.observation,
        })),
        measurementEvidence: enquiry.measurementEvidence,
        projectSpaces: enquiry.projectSpaces,
        tenantId: session.tenantId,
      });
      completedEnquiry = {
        ...completedEnquiry,
        assessment: {
          ...completedEnquiry.assessment,
          estimate: costing.estimate,
          evidenceCheck: costing.evidenceCheck,
          estimateNotice: costing.estimateNotice,
        },
      };
    }
    completedEnquiry = {
      ...completedEnquiry,
      photos: await Promise.all(
        completedEnquiry.photos.map(async (photo) => ({
          ...photo,
          reportImage: await annotateReportImage(
            photo.reportImage,
            enquiry.measurementEvidence.find(
              (evidence) => evidence.originalName === photo.originalName,
            ),
          ),
        })),
      ),
    };
    saveStage = "generating the project report";
    const report = await createEnquiryReport({
      ...completedEnquiry,
      photos: completedEnquiry.photos.map((photo) => ({
        description: photo.description,
        imageBytes: photo.reportImage,
        observation: photo.observation,
        originalName: photo.originalName,
      })),
    });
    const ownerEmail = session.email;
    const enquiryId = crypto.randomUUID();
    saveStage = "uploading the project report";
    const reportBlobName = await uploadProjectReport(
      ownerEmail,
      enquiryId,
      report,
    );
    saveStage = "saving the project record";
    await saveProjectEnquiry({
      id: enquiryId,
      ownerId: session.subject,
      ownerEmail,
      name: `${enquiry.projectType} in ${enquiry.location}`,
      projectType: enquiry.projectType,
      location: enquiry.location,
      data: JSON.stringify({
        ...completedEnquiry,
        photos: completedEnquiry.photos.map((photo) => ({
          blobName: photo.blobName,
          contentType: photo.contentType,
          description: photo.description,
          observation: photo.observation,
          originalName: photo.originalName,
        })),
      }),
      reportBlobName,
      tenantId: session.tenantId,
    });

    return Response.json({
      enquiryId,
      saved: true,
    });
  } catch (error) {
    console.error("BuildSimple enquiry save failed.", {
      message: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined,
      stage: saveStage,
    });
    return Response.json(
      {
        error: `The project could not be saved while ${saveStage}. Please try again.`,
      },
      { status: 503 },
    );
  }
}
