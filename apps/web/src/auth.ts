// Login for the web app (task 8.4): Auth.js with Keycloak (OpenID Connect).
//
// Flow: the browser is sent to Keycloak's login page -> Keycloak redirects back with a code ->
// Auth.js exchanges it (with our client secret, on the server) for tokens -> the tokens are kept
// in an ENCRYPTED cookie (AUTH_SECRET). Server code then sends the access token to the API.
//
// Access tokens live 5 minutes; jwt() refreshes them with the refresh token one minute early.
import NextAuth, { type DefaultSession } from 'next-auth';
import type { JWT } from 'next-auth/jwt';
import Keycloak from 'next-auth/providers/keycloak';
import { config } from '@sta/shared';

export type Role = 'agent' | 'viewer';

declare module 'next-auth' {
  interface Session {
    /** Sent to the API by the server-side proxy (lib/api-proxy.ts). */
    accessToken?: string;
    error?: 'RefreshTokenError';
    user: { username: string; roles: Role[] } & DefaultSession['user'];
  }
}

// What we keep inside the encrypted login cookie.
declare module 'next-auth/jwt' {
  interface JWT {
    accessToken?: string;
    refreshToken?: string;
    /** Seconds since 1970. */
    expiresAt?: number;
    username?: string;
    roles?: Role[];
    error?: 'RefreshTokenError';
  }
}

const { issuerUrl, clientId, clientSecret, cookieSecret } = config.auth;

/** Read the roles and the username from the access token (Keycloak already signed it). */
function claims(accessToken: string): { username?: string; roles: Role[] } {
  const part = accessToken.split('.')[1] ?? '';
  const payload = JSON.parse(Buffer.from(part, 'base64url').toString()) as {
    preferred_username?: string;
    realm_access?: { roles?: string[] };
  };
  const roles = (payload.realm_access?.roles ?? []).filter(
    (r): r is Role => r === 'agent' || r === 'viewer',
  );
  return { username: payload.preferred_username, roles };
}

/** Get a new access token with the refresh token (called when the old one is about to expire). */
async function refresh(token: JWT): Promise<JWT> {
  try {
    const res = await fetch(`${issuerUrl}/protocol/openid-connect/token`, {
      method: 'POST',
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        client_id: clientId ?? '',
        client_secret: clientSecret ?? '',
        refresh_token: token.refreshToken ?? '',
      }),
    });
    if (!res.ok) throw new Error(`refresh failed: ${res.status}`);
    const t = (await res.json()) as {
      access_token: string;
      refresh_token?: string;
      expires_in: number;
    };
    return {
      ...token,
      ...claims(t.access_token),
      accessToken: t.access_token,
      refreshToken: t.refresh_token ?? token.refreshToken,
      expiresAt: Math.floor(Date.now() / 1000) + t.expires_in,
      error: undefined,
    };
  } catch {
    // The Keycloak session ended (signed out elsewhere, idle timeout): sign in again.
    return { ...token, error: 'RefreshTokenError' };
  }
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  secret: cookieSecret,
  trustHost: true, // local development on localhost; set AUTH_URL in production
  providers: [Keycloak({ clientId, clientSecret, issuer: issuerUrl })],
  session: { strategy: 'jwt' },
  callbacks: {
    async jwt({ token, account }): Promise<JWT> {
      if (account?.access_token) {
        // First sign-in: keep Keycloak's tokens.
        return {
          ...token,
          ...claims(account.access_token),
          accessToken: account.access_token,
          refreshToken: account.refresh_token,
          expiresAt: account.expires_at,
        };
      }
      if (token.expiresAt && Date.now() / 1000 < token.expiresAt - 60) return token; // still valid
      return refresh(token);
    },
    async session({ session, token }) {
      session.accessToken = token.accessToken;
      session.error = token.error;
      session.user.username = token.username ?? session.user.name ?? 'unknown';
      session.user.roles = token.roles ?? [];
      return session;
    },
  },
});

/** Keycloak's logout URL: ends the Keycloak session too, then comes back to the app. */
export function keycloakLogoutUrl(): string {
  const params = new URLSearchParams({
    post_logout_redirect_uri: `http://localhost:${config.app.webPort}/`,
    client_id: clientId ?? '',
  });
  return `${issuerUrl}/protocol/openid-connect/logout?${params}`;
}
