import type { DefaultSession } from "next-auth";

type BuildSimpleRole = "client" | "builder" | "platformAdministrator";

declare module "next-auth" {
  interface Session {
    user?: DefaultSession["user"] & {
      subject: string;
      role: BuildSimpleRole;
      tenantId: string;
    };
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    subject?: string;
    role?: BuildSimpleRole;
    tenantId?: string;
  }
}
