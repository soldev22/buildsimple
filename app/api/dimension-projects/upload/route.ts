import { requireDimensionSession } from "@/lib/server/dimension-auth";
import { createDimensionUploadUrl } from "@/lib/server/enquiry-storage";

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const supportedTypes = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
]);

export async function POST(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin) {
    return Response.json({ error: "The upload request is not allowed." }, { status: 403 });
  }
  const session = await requireDimensionSession();
  if (!session) {
    return Response.json({ error: "Sign in before saving photos." }, { status: 401 });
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
    typeof candidate.projectId !== "string" ||
    !uuidPattern.test(candidate.projectId) ||
    typeof candidate.photoId !== "string" ||
    !uuidPattern.test(candidate.photoId) ||
    typeof candidate.fileName !== "string" ||
    !candidate.fileName.trim() ||
    candidate.fileName.length > 255 ||
    typeof candidate.contentType !== "string" ||
    !supportedTypes.has(candidate.contentType) ||
    typeof candidate.size !== "number" ||
    !Number.isInteger(candidate.size) ||
    candidate.size < 1 ||
    candidate.size > 5 * 1024 * 1024
  ) {
    return Response.json(
      { error: "Use a JPEG, PNG, or WebP photo no larger than 5 MB." },
      { status: 400 },
    );
  }

  try {
    return Response.json(
      await createDimensionUploadUrl(
        session.subject ?? session.email,
        candidate.projectId,
        candidate.photoId,
        candidate.fileName,
      ),
    );
  } catch (error) {
    console.error("Unable to prepare a dimension photo upload.", error);
    return Response.json(
      { error: "Cloud photo storage is temporarily unavailable." },
      { status: 503 },
    );
  }
}
