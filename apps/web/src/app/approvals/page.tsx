// Approvals page (task 4.5): review, edit, approve or reject what the triage agent proposed.
import { config } from '@sta/shared';
import { auth } from '@/auth';
import { ApprovalsPanel } from '@/components/approvals/approvals-panel';

export const metadata = { title: 'Approvals · Support Triage AI' };

// Task 8.4: the reviewer is the signed-in user; only the agent role may triage and decide.
// The API enforces the same rules; hiding buttons here only avoids confusing 403 errors.
export default async function ApprovalsPage() {
  if (!config.auth.required) return <ApprovalsPanel username="dev" canDecide />; // no-login mode
  const session = await auth();
  return (
    <ApprovalsPanel
      username={session?.user.username ?? 'unknown'}
      canDecide={session?.user.roles.includes('agent') ?? false}
    />
  );
}
