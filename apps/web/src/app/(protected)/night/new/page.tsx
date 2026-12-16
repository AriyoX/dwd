import type { Metadata } from 'next';
import { NewNightWizard } from '@/features/nights/new-night-wizard';
import { requireAuthenticatedUserId } from '@/lib/supabase/server';

export const metadata: Metadata = { title: 'Start a night' };

export default async function NewNightPage() {
  const userId = await requireAuthenticatedUserId();
  return (
    <main className="page-shell night-setup" id="main-content">
      <NewNightWizard userId={userId} key={userId} />
    </main>
  );
}
