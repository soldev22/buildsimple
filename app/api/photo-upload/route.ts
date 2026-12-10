import { createPhotoUploadUrl } from "@/lib/server/enquiry-storage";
import { requireDimensionSession } from "@/lib/server/dimension-auth";

const maximumPhotoSize = 5 * 1024 * 1024;
const supportedPhotoTypes = new Set([
  "image/heic",
  "image/heif",
  "image/jpeg",
  "image/png",
  "image/webp",
]);

export async function POST(request: Request) {
  const session = await requireDimensionSession();
  if (!session?.subject) {
    return Response.json(
      { error: "Sign in securely before uploading project photos." },
      { status: 401 },
    );
  }
  if (request.headers.get("origin") !== new URL(request.url).origin) {
    return Response.json({ error: "The upload request is not allowed." }, { status: 403 });
  }

  let value: unknown;
  try {
    value = await request.json();
  } catch {
    return Response.json({ error: "The photo details are invalid." }, { status: 400 });
  }

  if (!value || typeof value !== "object") {
    return Response.json({ error: "The photo details are invalid." }, { status: 400 });
  }

  const candidate = value as Record<string, unknown>;
  if (
    typeof candidate.fileName !== "string" ||
    !candidate.fileName.trim() ||
    candidate.fileName.length > 255 ||
    typeof candidate.contentType !== "string" ||
    !supportedPhotoTypes.has(candidate.contentType) ||
    typeof candidate.size !== "number" ||
    !Number.isInteger(candidate.size) ||
    candidate.size < 1 ||
    candidate.size > maximumPhotoSize
  ) {
    return Response.json(
      {
        error:
          "Each photo must be a JPEG, PNG, WebP, HEIC, or HEIF file no larger than 5 MB.",
      },
      { status: 400 },
    );
  }

  try {
    return Response.json(
      await createPhotoUploadUrl(session.subject, candidate.fileName.trim()),
    );
  } catch (error) {
    console.error("Unable to create a project photo upload.", error);
    return Response.json(
      { error: "Photo uploads are currently unavailable." },
      { status: 503 },
    );
  }
}
