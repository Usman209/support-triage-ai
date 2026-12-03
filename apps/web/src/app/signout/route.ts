// POST /signout (task 8.4): end the app session (cookie) AND the Keycloak session, so the next
// "sign in" really asks for a password again. POST (a form button), not a link: another website
// must not be able to sign users out with a simple <img src="/signout">.
import { keycloakLogoutUrl, signOut } from '@/auth';

export async function POST(): Promise<Response> {
  await signOut({ redirect: false });
  return Response.redirect(keycloakLogoutUrl(), 303);
}
