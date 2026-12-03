// Server-side helper for Next.js route handlers: forward a request to the Hono API.
// The browser only talks to its own origin; the API address stays on the server.
import { headers } from 'next/headers';
import { config } from '@sta/shared';
import { auth } from '@/auth';

/**
 * The browser's address, for the API's per-client rate limit (task 8.3). Without it the API
 * would see every user as this web server and they would all share one limit.
 */
export async function forwardedFor(): Promise<Record<string, string>> {
  const h = await headers();
  const ip = h.get('x-forwarded-for')?.split(',')[0]?.trim() || h.get('x-real-ip');
  return ip ? { 'X-Forwarded-For': ip } : {};
}

/**
 * Headers for every call to the API: the signed-in user's access token (task 8.4) and the
 * browser's address (task 8.3). The token never goes to the browser in a URL or in our JSON.
 */
export async function apiHeaders(): Promise<Record<string, string>> {
  const session = await auth();
  return {
    ...(session?.accessToken ? { Authorization: `Bearer ${session.accessToken}` } : {}),
    ...(await forwardedFor()),
  };
}

export async function proxyToApi(path: string, init: RequestInit = {}): Promise<Response> {
  try {
    const upstream = await fetch(`${config.app.apiUrl}${path}`, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(await apiHeaders()),
        ...(init.headers ?? {}),
      },
      // LLM calls (triage) can take a while; give the API time to answer or time out itself.
      signal: AbortSignal.timeout(config.llm.timeoutMs * 2 + 15_000),
      cache: 'no-store',
    });
    return new Response(await upstream.text(), {
      status: upstream.status,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch {
    return Response.json(
      { error: 'api_unreachable', message: 'The API is not reachable. Is `pnpm dev:api` running?' },
      { status: 502 },
    );
  }
}
