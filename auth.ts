import NextAuth from "next-auth";
import MicrosoftEntraID from "next-auth/providers/microsoft-entra-id";
import {
  getEntraEmail,
  getEntraRoles,
  getEntraSubject,
  getEntraTenantId,
  getExpectedEntraTenantId,
  mapEntraRole,
} from "@/lib/server/auth-claims";
import { getDefaultTenantId } from "@/lib/server/cosmos";
import { recordAccountSignIn } from "@/lib/server/account-store";

export const { handlers, auth } = NextAuth({
  providers: [
    MicrosoftEntraID({
      clientId: process.env.AUTH_MICROSOFT_ENTRA_ID_ID,
      clientSecret: process.env.AUTH_MICROSOFT_ENTRA_ID_SECRET,
      issuer: process.env.AUTH_MICROSOFT_ENTRA_ID_ISSUER,
      authorization: { params: { scope: "openid profile email" } },
      profile(profile) {
        return {
          id: getEntraSubject(profile),
          name: profile.name ?? null,
          email: getEntraEmail(profile),
          image: null,
        };
      },
    }),
  ],
  session: { strategy: "jwt" },
  callbacks: {
    async signIn({ profile }) {
      if (
        !profile ||
        !getEntraSubject(profile) ||
        !getEntraEmail(profile) ||
        getEntraTenantId(profile) !== getExpectedEntraTenantId()
      ) {
        return false;
      }
      await recordAccountSignIn({
        subject: getEntraSubject(profile),
        email: getEntraEmail(profile),
        displayName: typeof profile.name === "string" ? profile.name : null,
        role: mapEntraRole(getEntraRoles(profile)),
      });
      return true;
    },
    jwt({ token, profile }) {
      if (profile) {
        token.subject = getEntraSubject(profile);
        token.email = getEntraEmail(profile);
        token.role = mapEntraRole(getEntraRoles(profile));
        token.tenantId = getDefaultTenantId();
      }
      return token;
    },
    session({ session, token }) {
      if (
        session.user &&
        typeof token.subject === "string" &&
        typeof token.email === "string" &&
        (token.role === "client" ||
          token.role === "builder" ||
          token.role === "platformAdministrator") &&
        typeof token.tenantId === "string"
      ) {
        session.user.subject = token.subject;
        session.user.email = token.email;
        session.user.role = token.role;
        session.user.tenantId = token.tenantId;
      }
      return session;
    },
  },
});
