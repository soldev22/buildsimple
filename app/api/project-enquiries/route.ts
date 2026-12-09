import { requireDimensionSession } from "@/lib/server/dimension-auth";
import {
  getProjectEnquiry,
  listProjectEnquiries,
} from "@/lib/server/project-store";
import { createDimensionReadUrl } from "@/lib/server/enquiry-storage";
export { POST } from "../send-enquiry/route";

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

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
      return Response.json({
        enquiry: {
          ...enquiry,
          data: JSON.parse(enquiry.data),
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
