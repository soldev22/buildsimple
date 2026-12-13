import { requireDimensionSession } from "@/lib/server/dimension-auth";
import {
  deleteDimensionProject,
  deleteProjectEnquiry,
  getProjectEnquiry,
  listDimensionProjects,
  listProjectEnquiries,
  updateProjectEnquiry,
} from "@/lib/server/project-store";
import { createEnquiryReport } from "@/lib/server/enquiry-report";
import {
  createDimensionReadUrl,
  createPhotoReadUrl,
  deleteBlobIfExists,
  downloadPhoto,
  isOwnedProjectPhotoBlob,
  uploadProjectReport,
} from "@/lib/server/enquiry-storage";
import sharp from "sharp";
import {
  calculateMidpointEstimate,
  parseCostEstimate,
  type CostEstimate,
} from "@/lib/cost-estimate";
import {
  parseCostChallengeMessages,
  type CostChallengeMessage,
} from "@/lib/cost-challenge";
import {
  parsePhotoMeasurementEvidence,
  validatePricingPhotoMeasurements,
  type PhotoMeasurementEvidence,
} from "@/lib/project-pricing";
import { annotateReportImage } from "@/lib/server/photo-annotation";
import {
  parseFloorAreaM2,
  parseProjectSpaces,
  resolveProjectFloorAreaM2,
  type ProjectSpace,
} from "@/lib/project-spaces";
export { POST } from "../send-enquiry/route";

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const photoBlobPattern =
  /^project-photos\/(?:[0-9a-f]{32}\/)?[0-9a-f-]{36}\//i;
const dimensionBlobPattern =
  /^dimension-projects\/[0-9a-f]{32}\/[0-9a-f-]{36}\//i;

type FollowUpAnswer = {
  question: string;
  answer: string;
};

type Assessment = {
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

type StoredPhoto = {
  blobName: string;
  originalName: string;
  contentType: string;
  description: string;
  observation: string;
};

type ProjectData = {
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
  manualFloorAreaM2: number | null;
  projectFloorAreaM2: number | null;
  projectSpaces: ProjectSpace[];
  additionalInformation: string;
  imageDecision: "none" | "included";
  followUpAnswers: FollowUpAnswer[];
  assessment: Assessment;
  photos: StoredPhoto[];
  measurementEvidence: PhotoMeasurementEvidence[];
  costChallengeMessages: CostChallengeMessage[];
  confirmed: true;
};

function text(value: unknown, maximumLength = 2_000) {
  return typeof value === "string" &&
    value.trim() &&
    value.length <= maximumLength
    ? value.trim()
    : null;
}

function stringList(value: unknown, maximumItems = 12) {
  if (
    !Array.isArray(value) ||
    value.length > maximumItems ||
    !value.every((item) => text(item))
  ) {
    return null;
  }
  return value.map((item) => (item as string).trim());
}

function parseProjectData(
  value: unknown,
  requireCurrentMeasurements = false,
): ProjectData | null {
  if (!value || typeof value !== "object") {
    return null;
  }
  const candidate = value as Record<string, unknown>;
  const projectType = text(candidate.projectType, 120);
  const budget = text(candidate.budget, 120);
  const timeline = text(candidate.timeline, 120);
  const propertyAge = text(candidate.propertyAge, 120) ?? "Not recorded";
  const buildType = text(candidate.buildType, 120) ?? "Not recorded";
  const location = text(candidate.location, 200);
  const requirements = text(candidate.requirements, 4_000);
  const contact = text(candidate.contact, 200);
  const phone = text(candidate.phone, 40) ?? "Not provided";
  const addressLine = text(candidate.addressLine, 200) ?? "Not provided";
  const townOrCity = text(candidate.townOrCity, 120) ?? "Not provided";
  const postcode = text(candidate.postcode, 20) ?? "Not provided";
  const projectSpaces = parseProjectSpaces(candidate.projectSpaces);
  // Projects saved before manualFloorAreaM2 existed stored a hand-entered
  // total in projectFloorAreaM2 only when they had no measured spaces.
  const manualFloorAreaM2 =
    "manualFloorAreaM2" in candidate
      ? parseFloorAreaM2(candidate.manualFloorAreaM2)
      : projectSpaces && projectSpaces.length > 0
        ? null
        : parseFloorAreaM2(candidate.projectFloorAreaM2);
  const projectFloorAreaM2 =
    projectSpaces && typeof manualFloorAreaM2 !== "undefined"
      ? resolveProjectFloorAreaM2(manualFloorAreaM2, projectSpaces)
      : undefined;
  const additionalInformation =
    typeof candidate.additionalInformation === "string" &&
    candidate.additionalInformation.length <= 4_000
      ? candidate.additionalInformation.trim()
      : null;
  const assessmentValue =
    candidate.assessment && typeof candidate.assessment === "object"
      ? (candidate.assessment as Record<string, unknown>)
      : null;
  const summary = text(assessmentValue?.summary, 4_000);
  const feasibility = text(assessmentValue?.feasibility, 4_000);
  const risks = stringList(assessmentValue?.risks);
  const recommendations = stringList(assessmentValue?.recommendations);
  const evidenceCheck =
    typeof assessmentValue?.evidenceCheck === "undefined"
      ? []
      : stringList(assessmentValue.evidenceCheck);
  const noticeValue =
    assessmentValue?.estimateNotice &&
    typeof assessmentValue.estimateNotice === "object"
      ? (assessmentValue.estimateNotice as Record<string, unknown>)
      : null;
  const noticeReason = text(noticeValue?.reason, 1_000);
  const noticeSteps = noticeValue
    ? stringList(noticeValue.nextSteps, 6)
    : [];
  const estimateNotice =
    noticeValue === null
      ? null
      : noticeReason && noticeSteps
        ? { reason: noticeReason, nextSteps: noticeSteps }
        : null;
  const estimate =
    assessmentValue?.estimate === null ||
    typeof assessmentValue?.estimate === "undefined"
      ? null
      : parseCostEstimate(assessmentValue.estimate);
  const costChallengeMessages =
    typeof candidate.costChallengeMessages === "undefined"
      ? []
      : parseCostChallengeMessages(candidate.costChallengeMessages, estimate);
  const imageDecision =
    candidate.imageDecision === "none" || candidate.imageDecision === "included"
      ? candidate.imageDecision
      : Array.isArray(candidate.photos) && candidate.photos.length > 0
        ? "included"
        : "none";
  if (
    !projectType ||
    !budget ||
    !timeline ||
    !location ||
    !requirements ||
    !contact ||
    !projectSpaces ||
    typeof projectFloorAreaM2 === "undefined" ||
    additionalInformation === null ||
    !summary ||
    !feasibility ||
    !risks ||
    !recommendations ||
    !evidenceCheck ||
    (noticeValue !== null && !estimateNotice) ||
    !costChallengeMessages ||
    (assessmentValue?.estimate !== null &&
      typeof assessmentValue?.estimate !== "undefined" &&
      !estimate) ||
    !Array.isArray(candidate.followUpAnswers) ||
    candidate.followUpAnswers.length > 12 ||
    !Array.isArray(candidate.photos) ||
    candidate.photos.length > 12
  ) {
    return null;
  }

  const followUpAnswers: FollowUpAnswer[] = [];
  for (const value of candidate.followUpAnswers) {
    if (!value || typeof value !== "object") {
      return null;
    }
    const answer = value as Record<string, unknown>;
    const question = text(answer.question, 1_000);
    const response = text(answer.answer, 4_000);
    if (!question || !response) {
      return null;
    }
    followUpAnswers.push({ question, answer: response });
  }

  const photos: StoredPhoto[] = [];
  for (const value of candidate.photos) {
    if (!value || typeof value !== "object") {
      return null;
    }
    const photo = value as Record<string, unknown>;
    const originalName = text(photo.originalName, 255);
    const contentType = text(photo.contentType, 100);
    const description = text(photo.description, 1_000);
    const observation = text(photo.observation, 2_000);
    if (
      typeof photo.blobName !== "string" ||
      !photoBlobPattern.test(photo.blobName) ||
      !originalName ||
      !contentType ||
      !description ||
      !observation
    ) {
      return null;
    }
    photos.push({
      blobName: photo.blobName,
      originalName,
      contentType,
      description,
      observation,
    });
  }
  if (
    (imageDecision === "none" && photos.length > 0) ||
    (imageDecision === "included" && photos.length === 0)
  ) {
    return null;
  }
  const measurementEvidence =
    parsePhotoMeasurementEvidence(candidate.measurementEvidence ?? []) ?? null;
  if (!measurementEvidence) {
    return null;
  }
  if (
    requireCurrentMeasurements &&
    estimate &&
    validatePricingPhotoMeasurements(
      measurementEvidence,
      photos.map((photo) => photo.originalName),
    )
  ) {
    return null;
  }

  return {
    projectType,
    budget,
    timeline,
    propertyAge,
    buildType,
    location,
    requirements,
    contact,
    phone,
    addressLine,
    townOrCity,
    postcode,
    manualFloorAreaM2: manualFloorAreaM2 ?? null,
    projectFloorAreaM2,
    projectSpaces,
    additionalInformation,
    followUpAnswers,
    assessment: {
      summary,
      feasibility,
      risks,
      recommendations,
      estimate,
      evidenceCheck,
      estimateNotice,
    },
    imageDecision,
    photos,
    measurementEvidence,
    costChallengeMessages,
    confirmed: true,
  };
}

function parseDimensionBlobNames(value: string) {
  const parsed = JSON.parse(value) as { photos?: { blobName?: unknown }[] };
  if (!Array.isArray(parsed.photos)) {
    return [];
  }
  return parsed.photos.flatMap((photo) =>
    typeof photo.blobName === "string" &&
    dimensionBlobPattern.test(photo.blobName)
      ? [photo.blobName]
      : [],
  );
}

function sameOrigin(request: Request) {
  return request.headers.get("origin") === new URL(request.url).origin;
}

function storedEstimateTotal(value: string) {
  const candidate = JSON.parse(value) as {
    assessment?: { estimate?: unknown };
  };
  const storedEstimate = candidate.assessment?.estimate;
  if (storedEstimate === null || typeof storedEstimate === "undefined") {
    return null;
  }
  const estimate = parseCostEstimate(storedEstimate);
  if (!estimate) {
    throw new Error("Stored project estimate is invalid.");
  }
  return calculateMidpointEstimate(estimate).total;
}

export async function GET(request: Request) {
  const session = await requireDimensionSession();
  if (!session) {
    return Response.json(
      { error: "Sign in to view BuildSimple projects." },
      { status: 401 },
    );
  }
  try {
    const id = new URL(request.url).searchParams.get("id");
    if (id) {
      if (!uuidPattern.test(id)) {
        return Response.json(
          { error: "The project reference is invalid." },
          { status: 400 },
        );
      }
      const enquiry = await getProjectEnquiry(session, id);
      if (!enquiry) {
        return Response.json(
          { error: "The project was not found." },
          { status: 404 },
        );
      }
      const data = parseProjectData(JSON.parse(enquiry.data));
      if (!data) {
        throw new Error("Stored project data is invalid.");
      }
      return Response.json({
        enquiry: {
          ...enquiry,
          data: {
            ...data,
            photos: await Promise.all(
              data.photos.map(async (photo) => ({
                ...photo,
                readUrl: await createPhotoReadUrl(photo.blobName),
              })),
            ),
          },
          reportUrl: await createDimensionReadUrl(enquiry.reportBlobName),
        },
      });
    }

    const enquiries = await listProjectEnquiries(session);
    return Response.json({
      enquiries: await Promise.all(
        enquiries.map(async (enquiry) => ({
          id: enquiry.id,
          ownerEmail: enquiry.ownerEmail,
          name: enquiry.name,
          projectType: enquiry.projectType,
          location: enquiry.location,
          createdAt: enquiry.createdAt,
          updatedAt: enquiry.updatedAt,
          estimatedTotal: storedEstimateTotal(enquiry.data),
          reportUrl: await createDimensionReadUrl(enquiry.reportBlobName),
        })),
      ),
    });
  } catch (error) {
    console.error("Unable to read saved BuildSimple projects.", error);
    return Response.json(
      { error: "Saved BuildSimple projects are temporarily unavailable." },
      { status: 503 },
    );
  }
}

export async function PUT(request: Request) {
  if (!sameOrigin(request)) {
    return Response.json(
      { error: "The update request is not allowed." },
      { status: 403 },
    );
  }
  const session = await requireDimensionSession();
  if (!session?.subject) {
    return Response.json(
      { error: "Sign in securely before updating a project." },
      { status: 401 },
    );
  }
  const authenticatedSubject = session.subject;

  let candidate: Record<string, unknown>;
  try {
    const value = await request.json();
    if (!value || typeof value !== "object") {
      throw new Error("Invalid request body.");
    }
    candidate = value as Record<string, unknown>;
  } catch {
    return Response.json(
      { error: "The updated project is invalid." },
      { status: 400 },
    );
  }
  const id = typeof candidate.id === "string" ? candidate.id : "";
  const data = parseProjectData(candidate.data, true);
  if (!uuidPattern.test(id) || !data) {
    return Response.json(
      { error: "The updated project is invalid." },
      { status: 400 },
    );
  }

  try {
    const existing = await getProjectEnquiry(session, id);
    if (!existing) {
      return Response.json(
        { error: "The project was not found." },
        { status: 404 },
      );
    }
    const existingData = parseProjectData(JSON.parse(existing.data));
    if (!existingData) {
      throw new Error("Stored project data is invalid.");
    }
    const existingBlobNames = new Set(
      existingData.photos.map((photo) => photo.blobName),
    );
    if (
      data.photos.some(
        (photo) =>
          !existingBlobNames.has(photo.blobName) &&
          !isOwnedProjectPhotoBlob(photo.blobName, authenticatedSubject),
      )
    ) {
      return Response.json(
        { error: "One or more uploaded photos do not belong to this session." },
        { status: 403 },
      );
    }
    const contact = `${data.contact} <${existing.ownerEmail}>`;
    const reportPhotos = await Promise.all(
      data.photos.map(async (photo) => {
        const imageBytes = await sharp(await downloadPhoto(photo.blobName))
          .rotate()
          .resize(1_600, 1_600, {
            fit: "inside",
            withoutEnlargement: true,
          })
          .jpeg({ quality: 82 })
          .toBuffer();
        return {
          originalName: photo.originalName,
          description: photo.description,
          observation: photo.observation,
          imageBytes: await annotateReportImage(
            imageBytes,
            data.measurementEvidence.find(
              (evidence) => evidence.originalName === photo.originalName,
            ),
          ),
        };
      }),
    );
    const storedData = { ...data, contact };
    const report = await createEnquiryReport({
      ...storedData,
      photos: reportPhotos,
    });
    await uploadProjectReport(existing.ownerEmail, id, report);
    const updated = await updateProjectEnquiry(session, id, {
      name: `${data.projectType} in ${data.location}`,
      projectType: data.projectType,
      location: data.location,
      data: JSON.stringify(storedData),
    });
    if (!updated) {
      return Response.json(
        { error: "The project was not found." },
        { status: 404 },
      );
    }

    const retainedBlobNames = new Set(
      data.photos.map((photo) => photo.blobName),
    );
    const removedBlobNames = [...existingBlobNames].filter(
      (blobName) => !retainedBlobNames.has(blobName),
    );
    let cleanupWarning: string | undefined;
    try {
      await Promise.all(removedBlobNames.map(deleteBlobIfExists));
    } catch (error) {
      console.error("Unable to remove replaced project photos.", error);
      cleanupWarning =
        "The report was updated, but one or more removed photo files could not be cleaned up.";
    }

    return Response.json({
      cleanupWarning,
      reportUrl: await createDimensionReadUrl(updated.reportBlobName),
      updated: true,
    });
  } catch (error) {
    console.error("Unable to update the BuildSimple project.", error);
    return Response.json(
      { error: "The project could not be updated." },
      { status: 503 },
    );
  }
}

export async function DELETE(request: Request) {
  if (!sameOrigin(request)) {
    return Response.json(
      { error: "The delete request is not allowed." },
      { status: 403 },
    );
  }
  const session = await requireDimensionSession();
  if (!session?.subject) {
    return Response.json(
      { error: "Sign in securely before deleting a project." },
      { status: 401 },
    );
  }
  const id = new URL(request.url).searchParams.get("id") ?? "";
  if (!uuidPattern.test(id)) {
    return Response.json(
      { error: "The project reference is invalid." },
      { status: 400 },
    );
  }

  try {
    const enquiry = await getProjectEnquiry(session, id);
    if (!enquiry) {
      return Response.json(
        { error: "The project was not found." },
        { status: 404 },
      );
    }
    const data = parseProjectData(JSON.parse(enquiry.data));
    if (!data) {
      throw new Error("Stored project data is invalid.");
    }
    const dimensionProjects = (await listDimensionProjects(session)).filter(
      (project) => project.enquiryId === id,
    );
    const blobs = [
      enquiry.reportBlobName,
      ...data.photos.map((photo) => photo.blobName),
      ...dimensionProjects.flatMap((project) =>
        parseDimensionBlobNames(project.data),
      ),
    ];
    await Promise.all(blobs.map(deleteBlobIfExists));
    for (const project of dimensionProjects) {
      await deleteDimensionProject(session, project.id);
    }
    await deleteProjectEnquiry(session, id);
    return Response.json({ deleted: true });
  } catch (error) {
    console.error("Unable to delete the BuildSimple project.", error);
    return Response.json(
      { error: "The project could not be deleted." },
      { status: 503 },
    );
  }
}
