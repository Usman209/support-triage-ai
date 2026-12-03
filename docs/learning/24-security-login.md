# Step 24 (Task 8.4): Login with Keycloak (OIDC) and roles

## 1. Goal

Before this step, anyone who could reach the API could triage tickets and approve actions, and
the "reviewer" in the audit log was whatever name was typed in a box. Now:

- **Everyone signs in** through **Keycloak**, a free, open-source login server running in Docker.
- **Two roles:** `agent` may chat, triage and approve; `viewer` may chat and look, nothing else.
- **The API checks the login token on every request** and takes the reviewer name **from the
  token**, so it can't be faked.

## 2. The words

| Word              | Simple meaning                                                                          |
| ----------------- | --------------------------------------------------------------------------------------- |
| **OIDC**          | OpenID Connect: the standard way an app asks a login server "who is this user?"         |
| **Keycloak**      | Open-source login server (identity provider). Holds users, passwords, roles.            |
| **Realm**         | A separate space in Keycloak for one app: its own users, roles and settings.            |
| **Client**        | An app registered in the realm (ours: `support-triage-web`) with its own secret.        |
| **Access token**  | A signed JWT that says who the user is and which roles they have. Lives 5 minutes.      |
| **Refresh token** | Used by the web server to get a new access token without asking for the password again. |
| **JWKS**          | Keycloak's public keys. The API uses them to check a token's signature.                 |
| **401 vs 403**    | 401 = we don't know who you are (no or bad token). 403 = we know you, but you may not.  |

## 3. How a login works

```
1. Browser opens /approvals            -> web: not signed in -> "Sign in with Keycloak"
2. Browser goes to Keycloak            -> user types username + password ON KEYCLOAK'S PAGE
3. Keycloak redirects back with a code -> web SERVER swaps code + client secret for tokens
4. Tokens go into an encrypted cookie  (AUTH_SECRET); the browser never sees the password
5. Web server calls the API with  Authorization: Bearer <access token>
6. API checks signature (JWKS), issuer, expiry, azp; reads roles; agent-only routes check role
7. After ~4 minutes the web server refreshes the token quietly (refresh token)
```

The app **never sees the password**. Only Keycloak does.

## 4. What we built

| File                                     | What                                                                       |
| ---------------------------------------- | -------------------------------------------------------------------------- |
| `infra/docker/docker-compose.yml`        | Keycloak 26 container (port `KEYCLOAK_PORT`, dev mode)                     |
| `apps/api/scripts/auth-setup.ts`         | `pnpm auth:setup`: realm, roles, client, test users from `.env`            |
| `apps/api/src/middleware/auth.ts`        | `authenticate()` (verify token) + `requireRole()`                          |
| `apps/api/src/app.ts`, `routes/*.ts`     | Login on everything except `/` and `/health`; roles per route              |
| `apps/api/src/middleware/rate-limit.ts`  | Rate limit key = user id (8.3 said it would)                               |
| `apps/web/src/auth.ts`                   | Auth.js + Keycloak provider, token refresh, Keycloak logout URL            |
| `apps/web/src/middleware.ts`             | Not signed in: pages → sign-in page, `/api/*` → 401                        |
| `apps/web/src/app/signout/route.ts`      | POST /signout: ends the app cookie AND the Keycloak session                |
| `apps/web/src/lib/api-proxy.ts`          | Sends `Authorization: Bearer` to the API                                   |
| `apps/web/src/app/layout.tsx`, approvals | Shows the signed-in user; reviewer = signed-in user; read-only for viewers |
| `apps/api/src/middleware/auth.test.ts`   | 11 tests with a key pair made in the test (no Keycloak needed)             |
| `.env.example`, `config.ts`              | `AUTH_REQUIRED`, `KEYCLOAK_*`, `OIDC_*`, `AUTH_SECRET`, `AUTH_TEST_*`      |

## 5. Who may do what

| Route                                    | viewer | agent | no token |
| ---------------------------------------- | ------ | ----- | -------- |
| `GET /health`, `GET /`                   | ✓      | ✓     | ✓        |
| `POST /chat`                             | ✓      | ✓     | 401      |
| `GET /tickets/:ref`, `GET /approvals`    | ✓      | ✓     | 401      |
| `POST /tickets/:ref/triage`              | 403    | ✓     | 401      |
| `POST /approvals/:id/approve` / `reject` | 403    | ✓     | 401      |

## 6. Why each decision

| Decision                                          | Why                                                                    |
| ------------------------------------------------- | ---------------------------------------------------------------------- |
| Keycloak in Docker                                | Real OIDC, free, same protocol as Entra ID / Okta / Auth0 in companies |
| Setup by script, not a committed realm file       | Passwords and the client secret stay in `.env`, never in git           |
| API verifies tokens itself (JWKS)                 | No call to Keycloak per request; keys are cached                       |
| Check `azp` (the client)                          | A token issued to another app in the same realm is refused             |
| Reviewer from the token, not the body             | The body can say anything; the signed token can't be changed           |
| Hide buttons for viewers **and** check in the API | The UI is for comfort; the API is the security boundary                |
| Sign-out is a POST form                           | A link (`GET`) could be triggered by another website                   |
| `AUTH_REQUIRED=false` switch                      | Develop without Keycloak; a warning is logged; never in production     |
| Error message doesn't say why a token failed      | No hints for attackers ("expired" vs "bad signature")                  |

## 7. Results

| Check                                                                | Result                                                                    |
| -------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| Offline tests                                                        | 81/81 (67 AI + 14 API; 11 new for auth)                                   |
| Token claims (agent1 / viewer1)                                      | Right issuer, `azp`, role, 5-minute life; wrong password → 401            |
| Live API: no token / fake token / viewer approves / viewer triages   | 401 / 401 / 403 / 403                                                     |
| Live end to end (script clicks through the real Keycloak login page) | agent1 and viewer1 sign in; agent passes, viewer gets 403; sign-out → 401 |
| Token refresh (token life set to 70 s for the test)                  | New token after 15 s, request still 200                                   |
| No-login mode (`AUTH_REQUIRED=false`)                                | Pages and API work as the `dev` user                                      |

## 8. Known limits

- The access token is in the session JSON (`/api/auth/session`), so JavaScript in **the user's
  own browser** could read it. This is a common Auth.js pattern. The token lives 5 minutes, and a
  stricter design keeps tokens only on the server (a "backend for frontend" session store).
- Keycloak runs in **dev mode** (HTTP, built-in file database). Production: `start` mode, HTTPS,
  a real Postgres database (task 9).
- The password grant (`directAccessGrantsEnabled`) is on only so local scripts can get tokens.
  Turn it off in production.
- Keycloak is configured by a script. In a real company the identity team owns it (or it is code
  in Terraform).

## 9. Try it

1. `pnpm infra:up`, then `pnpm auth:setup`.
2. `pnpm dev:api` and `pnpm dev:web`, open http://localhost:3010/approvals → Keycloak login.
3. Sign in as `agent1` (password: `AUTH_TEST_AGENT_PASSWORD` in `.env`): triage and approve work,
   and the approval shows `user:agent1`.
4. Sign out, sign in as `viewer1`: no triage box, "Read-only" under each action.
5. `curl -i http://localhost:3011/approvals` → 401.
6. Keycloak admin console: http://localhost:8180/admin (user `admin`, `KEYCLOAK_ADMIN_PASSWORD`).

## 10. Problems and fixes

| Problem                                             | Cause                                                                                          | Fix                                             |
| --------------------------------------------------- | ---------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| Docker not running                                  | Docker Desktop was closed                                                                      | Start Docker Desktop                            |
| Reviewer name came from the request body            | Built before login existed (4.4)                                                               | Reviewer = signed-in user from the token        |
| Test login: Keycloak answered 400                   | Its cookies are `Secure`; Python requests won't send them over http (browsers do on localhost) | Test script treats localhost like a browser     |
| Auth.js `jwt()` type error                          | Extra token fields were cast, not declared                                                     | Declare them on Auth.js's `JWT` type            |
| `CryptoKey` unknown in API tests                    | The API's tsconfig has Node types only                                                         | Use the key type jose returns                   |
| Web still demanded login with `AUTH_REQUIRED=false` | Only the API knew the switch                                                                   | Web middleware and approvals page follow it too |

## 11. Interview questions

- **How does your API know who the user is?** It verifies the OIDC access token itself: the
  signature with Keycloak's public keys (JWKS), the issuer, the expiry and the client (`azp`).
  Then it reads the roles.
- **401 or 403?** 401 when there is no valid token; 403 when the user is known but lacks the role.
- **Why not trust a "reviewer" field?** Anything in the body can be faked; the signed token can't.
- **Where should tokens live in a web app?** On the server (encrypted cookie or server session).
  The browser should never see the password, and ideally not the access token either.

## 12. Takeaways

- Use a real identity provider; never build password handling yourself.
- Check identity and permissions in the API, not only in the UI.
- Take "who did it" from the verified token, never from user input.
