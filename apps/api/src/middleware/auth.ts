// Login check (task 8.4): every request except /health must carry a valid OIDC access token
// from Keycloak in "Authorization: Bearer <token>". We check, in code, without calling Keycloak
// on each request:
//   - the signature, with Keycloak's public keys (JWKS, downloaded once and cached)
//   - the issuer (our realm) and the expiry
//   - azp = our web client (a token issued to another app is refused)
// Roles come from realm_access.roles: "agent" may triage and approve, "viewer" may only read.
//
// AUTH_REQUIRED=false (local development without Keycloak): every request acts as a "dev" user
// with the agent role, and a warning is printed at startup.
import type { Context, MiddlewareHandler } from 'hono';
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose';
import { config } from '@sta/shared';

export type Role = 'agent' | 'viewer';

export interface AuthUser {
  /** Stable user id from Keycloak (the token's "sub"). */
  id: string;
  /** Login name, shown in the UI and written to the audit log. */
  username: string;
  roles: Role[];
}

declare module 'hono' {
  interface ContextVariableMap {
    user: AuthUser;
  }
}

const KNOWN_ROLES: Role[] = ['agent', 'viewer'];
export const DEV_USER: AuthUser = { id: 'dev', username: 'dev', roles: ['agent'] };

export interface AuthOptions {
  required: boolean;
  issuer?: string;
  clientId?: string;
  /** Public keys; defaults to the issuer's JWKS URL. Tests pass a local key set. */
  keys?: JWTVerifyGetKey;
}

const unauthorized = (c: Context, message: string) =>
  c.json({ error: 'unauthorized', message }, 401, { 'WWW-Authenticate': 'Bearer' });

export function authenticate(
  options: AuthOptions = {
    required: config.auth.required,
    issuer: config.auth.issuerUrl,
    clientId: config.auth.clientId,
  },
): MiddlewareHandler {
  if (!options.required) {
    console.warn('[auth] AUTH_REQUIRED=false: no login, every request is the "dev" agent user');
    return async (c, next) => {
      c.set('user', DEV_USER);
      await next();
    };
  }
  if (!options.issuer || !options.clientId) {
    throw new Error('AUTH_REQUIRED=true needs OIDC_ISSUER_URL and OIDC_CLIENT_ID in .env');
  }
  const issuer = options.issuer;
  const clientId = options.clientId;
  const keys =
    options.keys ?? createRemoteJWKSet(new URL(`${issuer}/protocol/openid-connect/certs`));

  return async (c, next) => {
    const header = c.req.header('authorization') ?? '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    if (!token) return unauthorized(c, 'Sign in first (no access token).');
    try {
      const { payload } = await jwtVerify(token, keys, { issuer, clockTolerance: 30 });
      if (payload.azp !== clientId) return unauthorized(c, 'Token was issued to another app.');
      const realmRoles = (payload.realm_access as { roles?: string[] } | undefined)?.roles ?? [];
      c.set('user', {
        id: String(payload.sub),
        username: String(payload.preferred_username ?? payload.sub),
        roles: KNOWN_ROLES.filter((r) => realmRoles.includes(r)),
      });
    } catch {
      // Expired, bad signature, wrong issuer: never tell the caller which (no hints for attackers).
      return unauthorized(c, 'Invalid or expired access token. Sign in again.');
    }
    await next();
  };
}

/** Allow the request only when the user has at least one of the roles. */
export function requireRole(...roles: Role[]): MiddlewareHandler {
  return async (c, next) => {
    const user = c.get('user');
    if (!user || !roles.some((r) => user.roles.includes(r))) {
      return c.json(
        { error: 'forbidden', message: `This needs the role: ${roles.join(' or ')}.` },
        403,
      );
    }
    await next();
  };
}
