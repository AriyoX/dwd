import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { notFound } from 'next/navigation';
import { getNightMemoryStatus } from '@dwd/data';
import { createServerSupabaseClient, requireAuthenticatedUserId } from '@/lib/supabase/server';
import { MemoriesGallery } from '@/features/photos/memories-gallery';

export const metadata = { title: 'Memories' };

export default async function NightPhotosPage({
  params,
}: {
  params: Promise<{ nightId: string }>;
}) {
  const { nightId } = await params;
  const userId = await requireAuthenticatedUserId();
  const client = await createServerSupabaseClient();
  const status = await getNightMemoryStatus(client, nightId).catch(() => null);
  if (!status) notFound();
  return (
    <main className="page-shell" id="main-content">
      <header className="topbar">
        <Link href={status.active ? `/night/${nightId}` : '/history'} className="back-link">
          <ArrowLeft size={17} aria-hidden="true" /> {status.active ? 'Tonight' : 'Night history'}
        </Link>
      </header>
      <MemoriesGallery key={`${userId}:${nightId}`} nightId={nightId} currentUserId={userId} />
    </main>
  );
}
