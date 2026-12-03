// Offline tests for login and roles (task 8.4). A key pair made in the test plays Keycloak:
// we sign our own tokens and give the middleware the matching public key. No Keycloak needed.
import assert from 'node:assert/strict';
import { before, describe, it } from 'node:test';
import { Hono } from 'hono';
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT, type JWTVerifyGetKey } from 'jose';
import { authenticate, requireRole } from './auth';

/** The key type jose returns (Node has no global CryptoKey type in this tsconfig). */
type SigningKey = Awaited<ReturnType<typeof generateKeyPair>>['privateKey'];

const ISSUER = 'http://keycloak.test/realms/support-triage';
const CLIENT = 'support-triage-web';

let privateKey: SigningKey;
let otherKey: SigningKey;
let keys: JWTVerifyGetKey;

before(async () => {
  const pair = await generateKeyPair('RS256');
  privateKey = pair.privateKey;
  otherKey = (await generateKeyPair('RS256')).privateKey;
  const jwk = { ...(await exportJWK(pair.publicKey)), kid: 'k1', alg: 'RS256' };
  keys = createLocalJWKSet({ keys: [jwk] });
});

function token(
  claims: Record<string, unknown> = {},
  opts: { key?: SigningKey; expiresIn?: string; issuer?: string } = {},
) {
  return new SignJWT({
    azp: CLIENT,
    preferred_username: 'agent1',
    realm_access: { roles: ['agent', 'offline_access'] },
    ...claims,
  })
    .setProtectedHeader({ alg: 'RS256', kid: 'k1' })
    .setSubject('user-123')
    .setIssuer(opts.issuer ?? ISSUER)
    .setIssuedAt()
    .setExpirationTime(opts.expiresIn ?? '5m')
    .sign(opts.key ?? privateKey);
}

function testApp() {
  const app = new Hono();
  app.use('*', authenticate({ required: true, issuer: ISSUER, clientId: CLIENT, keys }));
  app.get('/read', requireRole('agent', 'viewer'), (c) => c.json(c.get('user')));
  app.post('/approve', requireRole('agent'), (c) => c.json({ by: c.get('user').username }));
  return app;
}

const call = async (path: string, bearer?: string, method = 'GET') =>
  testApp().request(path, {
    method,
    headers: bearer ? { Authorization: `Bearer ${bearer}` } : {},
  });

describe('authenticate: refuses bad tokens with 401', () => {
  it('no token', async () => assert.equal((await call('/read')).status, 401));
  it('garbage token', async () => assert.equal((await call('/read', 'not.a.jwt')).status, 401));
  it('signed with another key (forged)', async () =>
    assert.equal((await call('/read', await token({}, { key: otherKey }))).status, 401));
  it('expired', async () =>
    assert.equal((await call('/read', await token({}, { expiresIn: '-10m' }))).status, 401));
  it('wrong issuer (another realm)', async () =>
    assert.equal(
      (await call('/read', await token({}, { issuer: 'http://evil.test/realms/x' }))).status,
      401,
    ));
  it('issued to another app (azp)', async () =>
    assert.equal((await call('/read', await token({ azp: 'other-app' }))).status, 401));
});

describe('authenticate + requireRole', () => {
  it('a valid agent token passes and gives the user from the token', async () => {
    const res = await call('/read', await token());
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { id: 'user-123', username: 'agent1', roles: ['agent'] });
  });

  it('a viewer may read but not approve (403)', async () => {
    const viewer = await token({
      preferred_username: 'viewer1',
      realm_access: { roles: ['viewer'] },
    });
    assert.equal((await call('/read', viewer)).status, 200);
    assert.equal((await call('/approve', viewer, 'POST')).status, 403);
  });

  it('an agent may approve, and the reviewer is the signed-in user', async () => {
    const res = await call('/approve', await token(), 'POST');
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { by: 'agent1' });
  });

  it('a user without our roles gets 403', async () => {
    const nobody = await token({ realm_access: { roles: ['offline_access'] } });
    assert.equal((await call('/read', nobody)).status, 403);
  });
});

describe('AUTH_REQUIRED=false', () => {
  it('acts as the dev agent user without a token', async () => {
    const app = new Hono();
    app.use('*', authenticate({ required: false }));
    app.post('/approve', requireRole('agent'), (c) => c.json({ by: c.get('user').username }));
    const res = await app.request('/approve', { method: 'POST' });
    assert.deepEqual(await res.json(), { by: 'dev' });
  });
});
