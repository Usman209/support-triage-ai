// Root layout: global styles, top navigation and the signed-in user (task 8.4).
// TODO task 3: switch to shadcn/ui components.
import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { auth } from '@/auth';
import './globals.css';

export const metadata: Metadata = {
  title: 'Support Triage AI',
  description: 'Support-ticket triage assistant',
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const session = await auth();
  const user = session?.user;
  return (
    <html lang="en">
      <body>
        <nav className="nav">
          <Link href="/" className="brand">
            Support Triage AI
          </Link>
          <Link href="/chat">Chat</Link>
          <Link href="/approvals">Approvals</Link>
          <Link href="/dashboard">Dashboard</Link>
          {user && (
            <span className="nav-user">
              <span>
                {user.username}{' '}
                <span className="muted small">({user.roles.join(', ') || 'no role'})</span>
              </span>
              <form method="post" action="/signout">
                <button type="submit" className="link-button">
                  Sign out
                </button>
              </form>
            </span>
          )}
        </nav>
        <main>{children}</main>
      </body>
    </html>
  );
}
