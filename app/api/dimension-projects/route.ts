import { requireDimensionSession } from "@/lib/server/dimension-auth";
import {
  deleteDimensionProject,
  getDimensionProject,
  listDimensionProjects,
  saveDimensionProject,
} from "@/lib/server/project-store";
import {
  createDimensionReadUrl,
  deleteDimensionBlob,
} from "@/lib/server/enquiry-storage";

type StoredPhoto = {
  blobName: string;
} & Record<string, unknown>;

type StoredData = {
  version: 1;
  photos: StoredPhoto[];
} & Record<string, unknown>;

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function parseData(value: unknown): StoredData | null {
  if (!value || typeof value !== "object") {
    return null;
  }
  const candidate = value as Record<string, unknown>;
  if (candidate.version !== 1 || !Array.isArray(candidate.photos)) {
    return null;
  }
  const photos: StoredPhoto[] = [];
  for (const item of candidate.photos) {
    if (!item || typeof item !== "object") {
      return null;
    }
    const photo = item as Record<string, unknown>;
    if (
      typeof photo.blobName !== "string" ||
      !/^dimension-projects\/[0-9a-f]{32}\/[0-9a-f-]{36}\//i.test(
        photo.blobName,
      )
    ) {
      return null;
    }
    photos.push(photo as StoredPhoto);
  }
  return { ...candidate, version: 1, photos };
}

export async function GET(request: Request) {
  const session = await requireDimensionSession();
  if (!session) {
    return Response.json({ error: "Sign in to view saved projects." }, { status: 401 });
  }
  const id = new URL(request.url).searchParams.get("id");
  try {
    if (!id) {
      const projects = await listDimensionProjects(session);
      return Response.json({
        projects: projects.map((project) => ({
          id: project.id,
          enquiryId: project.enquiryId,
          ownerEmail: project.ownerEmail,
          name: project.name,
          createdAt: project.createdAt,
          updatedAt: project.updatedAt,
        })),
      });
    }
    if (!uuidPattern.test(id)) {
      return Response.json({ error: "The project reference is invalid." }, { status: 400 });
    }
    const project = await getDimensionProject(session, id);
    if (!project) {
      return Response.json({ error: "The project was not found." }, { status: 404 });
    }
    const data = parseData(JSON.parse(project.data));
    if (!data) {
      throw new Error("Stored dimension project data is invalid.");
    }
    return Response.json({
      project: {
        ...project,
        data: {
          ...data,
          photos: await Promise.all(
            data.photos.map(async (photo) => ({
              ...photo,
              readUrl: await createDimensionReadUrl(photo.blobName),
            })),
          ),
        },
      },
    });
  } catch (error) {
    console.error("Unable to read dimension projects.", error);
    return Response.json(
      { error: "Saved projects are temporarily unavailable." },
      { status: 503 },
    );
  }
}

export async function POST(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin) {
    return Response.json({ error: "The save request is not allowed." }, { status: 403 });
  }
  const session = await requireDimensionSession();
  if (!session) {
    return Response.json({ error: "Sign in before saving a project." }, { status: 401 });
  }

  let value: unknown;
  try {
    value = await request.json();
  } catch {
    return Response.json({ error: "The project data is invalid." }, { status: 400 });
  }
  if (!value || typeof value !== "object") {
    return Response.json({ error: "The project data is invalid." }, { status: 400 });
  }
  const candidate = value as Record<string, unknown>;
  const data = parseData(candidate.data);
  const enquiryId =
    typeof candidate.enquiryId === "string" ? candidate.enquiryId : "";
  const name =
    typeof candidate.name === "string" ? candidate.name.trim() : "";
  if (
    typeof candidate.id !== "string" ||
    !uuidPattern.test(candidate.id) ||
    !uuidPattern.test(enquiryId) ||
    !name ||
    name.length > 120 ||
    !data
  ) {
    return Response.json({ error: "The project data is invalid." }, { status: 400 });
  }
  const serialized = JSON.stringify(data);
  if (Buffer.byteLength(serialized, "utf8") > 60_000) {
    return Response.json(
      { error: "This project contains too many dimension lines to save." },
      { status: 413 },
    );
  }

  try {
    const project = await saveDimensionProject(session, {
      id: candidate.id,
      enquiryId,
      name,
      data: serialized,
    });
    return Response.json({
      project: {
        id: project.id,
        enquiryId: project.enquiryId,
        name: project.name,
        ownerEmail: project.ownerEmail,
        updatedAt: project.updatedAt,
      },
    });
  } catch (error) {
    console.error("Unable to save a dimension project.", error);
    return Response.json(
      { error: "The project could not be saved." },
      { status: 503 },
    );
  }
}

export async function DELETE(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin) {
    return Response.json({ error: "The delete request is not allowed." }, { status: 403 });
  }
  const session = await requireDimensionSession();
  if (!session) {
    return Response.json({ error: "Sign in before deleting a project." }, { status: 401 });
  }
  const id = new URL(request.url).searchParams.get("id");
  if (!id || !uuidPattern.test(id)) {
    return Response.json({ error: "The project reference is invalid." }, { status: 400 });
  }

  try {
    const project = await deleteDimensionProject(session, id);
    if (!project) {
      return Response.json({ error: "The project was not found." }, { status: 404 });
    }
    const data = parseData(JSON.parse(project.data));
    if (data) {
      await Promise.all(
        data.photos.map((photo) => deleteDimensionBlob(photo.blobName)),
      );
    }
    return Response.json({ deleted: true });
  } catch (error) {
    console.error("Unable to delete a dimension project.", error);
    return Response.json(
      { error: "The project could not be deleted." },
      { status: 503 },
    );
  }
}
