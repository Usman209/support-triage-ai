// Keycloak setup (task 8.4): realm, roles, web client and two local test users, all from .env.
// Idempotent: run it again any time (after changing a password or the web port in .env).
// Nothing secret is committed: the client secret and passwords live only in .env.
//
//   pnpm infra:up      start Keycloak (docker compose)
//   pnpm auth:setup    this script
//
// Result: realm "support-triage" with roles agent and viewer, client "support-triage-web",
// users agent1 (agent) and viewer1 (viewer).
import { config } from '@sta/shared';

const { auth, app } = config;
if (!auth.issuerUrl || !auth.clientId || !auth.clientSecret || !auth.keycloakAdminPassword) {
  throw new Error(
    'Set OIDC_ISSUER_URL, OIDC_CLIENT_ID, OIDC_CLIENT_SECRET and KEYCLOAK_ADMIN_PASSWORD in .env',
  );
}
const issuer = new URL(auth.issuerUrl);
const base = issuer.origin; // http://localhost:8180
const realm = issuer.pathname.split('/').filter(Boolean).pop()!; // support-triage
const webOrigin = `http://localhost:${app.webPort}`;

const ROLES = [
  { name: 'agent', description: 'Support agent: chat, triage tickets, approve or reject actions' },
  { name: 'viewer', description: 'Read only: chat and view approvals, cannot triage or approve' },
];
const USERS = [
  {
    username: 'agent1',
    role: 'agent',
    password: auth.testAgentPassword,
    firstName: 'Agent',
    lastName: 'One',
  },
  {
    username: 'viewer1',
    role: 'viewer',
    password: auth.testViewerPassword,
    firstName: 'Viewer',
    lastName: 'One',
  },
];

let token = '';

async function api(method: string, path: string, body?: unknown): Promise<Response> {
  const res = await fetch(`${base}/admin/realms${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok && res.status !== 404) {
    throw new Error(`${method} ${path} -> ${res.status} ${await res.text()}`);
  }
  return res;
}

async function adminToken(): Promise<string> {
  const res = await fetch(`${base}/realms/master/protocol/openid-connect/token`, {
    method: 'POST',
    body: new URLSearchParams({
      grant_type: 'password',
      client_id: 'admin-cli',
      username: auth.keycloakAdminUser ?? 'admin',
      password: auth.keycloakAdminPassword!,
    }),
  });
  if (!res.ok)
    throw new Error(`Keycloak admin login failed (${res.status}). Is it running? pnpm infra:up`);
  return ((await res.json()) as { access_token: string }).access_token;
}

async function main() {
  token = await adminToken();

  // 1. Realm (a separate "tenant" for this app; the master realm is only for Keycloak admins).
  if ((await api('GET', `/${realm}`)).status === 404) {
    await api('POST', '', { realm, enabled: true });
    console.log(`created realm ${realm}`);
  }
  await api('PUT', `/${realm}`, {
    realm,
    enabled: true,
    accessTokenLifespan: 300, // 5 minutes; the web app refreshes it
    bruteForceProtected: true, // lock an account after repeated wrong passwords
    loginWithEmailAllowed: false,
  });

  // 2. Realm roles. They appear in the access token as realm_access.roles.
  for (const role of ROLES) {
    if ((await api('GET', `/${realm}/roles/${role.name}`)).status === 404) {
      await api('POST', `/${realm}/roles`, role);
      console.log(`created role ${role.name}`);
    }
  }

  // 3. The web app's client: confidential, authorization code flow with PKCE.
  const client = {
    clientId: auth.clientId,
    name: 'Support Triage AI (web)',
    enabled: true,
    protocol: 'openid-connect',
    publicClient: false,
    secret: auth.clientSecret,
    standardFlowEnabled: true,
    // Password grant: ONLY so local scripts and curl tests can get a token. Turn it off in production.
    directAccessGrantsEnabled: true,
    redirectUris: [`${webOrigin}/*`],
    webOrigins: [webOrigin],
    attributes: {
      'pkce.code.challenge.method': 'S256',
      'post.logout.redirect.uris': `${webOrigin}/*`,
    },
  };
  const found = (await (
    await api('GET', `/${realm}/clients?clientId=${auth.clientId}`)
  ).json()) as {
    id: string;
  }[];
  if (found[0]) await api('PUT', `/${realm}/clients/${found[0].id}`, client);
  else {
    await api('POST', `/${realm}/clients`, client);
    console.log(`created client ${auth.clientId}`);
  }

  // 4. Test users with a password from .env and one realm role each.
  for (const u of USERS) {
    if (!u.password) {
      console.log(`skipped ${u.username}: no password in .env`);
      continue;
    }
    const list = (await (
      await api('GET', `/${realm}/users?username=${u.username}&exact=true`)
    ).json()) as {
      id: string;
    }[];
    let id = list[0]?.id;
    const profile = {
      username: u.username,
      enabled: true,
      firstName: u.firstName,
      lastName: u.lastName,
      email: `${u.username}@example.com`,
      emailVerified: true,
      requiredActions: [],
    };
    if (!id) {
      const res = await api('POST', `/${realm}/users`, profile);
      id = res.headers.get('location')?.split('/').pop();
      console.log(`created user ${u.username}`);
    } else await api('PUT', `/${realm}/users/${id}`, profile);
    await api('PUT', `/${realm}/users/${id}/reset-password`, {
      type: 'password',
      value: u.password,
      temporary: false,
    });
    const role = (await (await api('GET', `/${realm}/roles/${u.role}`)).json()) as object;
    await api('POST', `/${realm}/users/${id}/role-mappings/realm`, [role]);
  }

  console.log(`Keycloak ready: ${auth.issuerUrl}`);
  console.log(`  users: agent1 (agent), viewer1 (viewer); passwords are in .env (AUTH_TEST_*)`);
  console.log(`  admin console: ${base}/admin  (user ${auth.keycloakAdminUser ?? 'admin'})`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
