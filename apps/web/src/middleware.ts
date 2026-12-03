// Every page and API route of the web app needs a signed-in user (task 8.4).
// Not signed in: pages redirect to the Keycloak login, /api/* calls get 401 JSON.
// Runs on the Node.js runtime because the shared config reads .env with node:fs.
import { NextResponse } from 'next/server';
import { config as appConfig } from '@sta/shared';
import { auth } from '@/auth';

export default auth((req) => {
  // AUTH_REQUIRED=false: local development without Keycloak (the API uses its "dev" user).
  if (!appConfig.auth.required) return NextResponse.next();
  if (req.auth && !req.auth.error) return NextResponse.next();
  if (req.nextUrl.pathname.startsWith('/api/')) {
    return NextResponse.json(
      { error: 'unauthorized', message: 'Your session ended. Reload the page and sign in.' },
      { status: 401 },
    );
  }
  // Auth.js sign-in page (a "Sign in with Keycloak" button; starting the login needs a CSRF token).
  const signin = new URL('/api/auth/signin', req.nextUrl.origin);
  signin.searchParams.set('callbackUrl', req.nextUrl.href);
  return NextResponse.redirect(signin);
});

export const config = {
  runtime: 'nodejs',
  // Everything except Auth.js itself, the sign-out page and static files.
  matcher: ['/((?!api/auth|signout|_next/static|_next/image|favicon.ico).*)'],
};
