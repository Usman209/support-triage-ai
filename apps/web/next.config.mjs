// Next.js config. Workspace packages ship TypeScript source, so Next must transpile them.
// Task 8.5: security headers on every page and route.
import { PHASE_DEVELOPMENT_SERVER } from 'next/constants.js';

/**
 * Content Security Policy: the browser may only load scripts, styles, images and connections
 * from our own origin, and no other site may show our pages in a frame (clickjacking).
 * 'unsafe-inline' scripts: Next.js App Router writes small inline scripts without a nonce.
 * Development adds 'unsafe-eval' and websockets for hot reload.
 */
function contentSecurityPolicy(dev) {
  return [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ''}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    `connect-src 'self'${dev ? ' ws: wss:' : ''}`,
    "object-src 'none'",
    "base-uri 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
}

/** @type {(phase: string) => import('next').NextConfig} */
export default function nextConfig(phase) {
  const dev = phase === PHASE_DEVELOPMENT_SERVER;
  return {
    transpilePackages: ['@sta/shared'],
    poweredByHeader: false, // don't advertise "X-Powered-By: Next.js"
    async headers() {
      return [
        {
          source: '/:path*',
          headers: [
            { key: 'Content-Security-Policy', value: contentSecurityPolicy(dev) },
            { key: 'X-Frame-Options', value: 'DENY' }, // older browsers: no framing
            { key: 'X-Content-Type-Options', value: 'nosniff' },
            { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
            { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
          ],
        },
      ];
    },
  };
}
