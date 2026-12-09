import { createMagicLinkToken } from "@/lib/server/dimension-store";

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const postmarkUrl = "https://api.postmarkapp.com/email";

function configuredValue(name: string) {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Missing required authentication configuration: ${name}`);
  }
  return value;
}

export async function POST(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin) {
    return Response.json({ error: "The sign-in request is not allowed." }, { status: 403 });
  }

  let value: unknown;
  try {
    value = await request.json();
  } catch {
    return Response.json({ error: "Enter a valid email address." }, { status: 400 });
  }
  const email =
    value &&
    typeof value === "object" &&
    typeof (value as Record<string, unknown>).email === "string"
      ? ((value as Record<string, unknown>).email as string)
          .trim()
          .toLowerCase()
      : "";
  if (!emailPattern.test(email) || email.length > 254) {
    return Response.json({ error: "Enter a valid email address." }, { status: 400 });
  }

  try {
    const builderEmail = configuredValue("BUILDER_ENQUIRY_EMAIL").toLowerCase();
    const role = email === builderEmail ? "builder" : "client";
    const token = await createMagicLinkToken(email, role);
    const signInUrl = new URL("/api/dimension-auth/verify", request.url);
    signInUrl.searchParams.set("token", token);
    const response = await fetch(postmarkUrl, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        "X-Postmark-Server-Token": configuredValue("POSTMARK_SERVER_TOKEN"),
      },
      body: JSON.stringify({
        From: configuredValue("POSTMARK_FROM_EMAIL"),
        To: email,
        MessageStream:
          process.env.POSTMARK_MESSAGE_STREAM?.trim() || "outbound",
        Subject: "Your BuildSimple photo dimensions sign-in link",
        TextBody: `Use this private link within 15 minutes to open your saved BuildSimple dimension projects:\n\n${signInUrl.toString()}\n\nIf you did not request this link, you can ignore this email.`,
        HtmlBody: `<p>Use the private link below within 15 minutes to open your saved BuildSimple dimension projects.</p><p><a href="${signInUrl.toString()}">Open my BuildSimple projects</a></p><p>If you did not request this link, you can ignore this email.</p>`,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      console.error("Postmark rejected a dimension sign-in email.", {
        status: response.status,
      });
      return Response.json(
        { error: "The sign-in email could not be sent." },
        { status: 502 },
      );
    }
    return Response.json({ sent: true });
  } catch (error) {
    console.error("Dimension sign-in request failed.", error);
    return Response.json(
      { error: "Sign-in is temporarily unavailable." },
      { status: 503 },
    );
  }
}
