'use client';

import Link from 'next/link';
import { Camera } from 'lucide-react';
import { useEffect, useState } from 'react';
import { memoryPrompt } from '@dwd/contracts';
import { getNightMemoryStatus } from '@dwd/data';
import { Button } from '@/components/ui/button';
import { createBrowserSupabaseClient } from '@/lib/supabase/browser';

export function MemoryPrompt({ nightId, owner }: { nightId: string; owner: string }) {
  const [prompt, setPrompt] = useState<ReturnType<typeof memoryPrompt>>(null);
  useEffect(() => {
    let active = true;
    let loading = false;
    const client = createBrowserSupabaseClient();
    const update = async () => {
      if (loading || document.hidden || !navigator.onLine) return;
      loading = true;
      try {
        const status = await getNightMemoryStatus(client, nightId);
        const next = memoryPrompt(status, owner, nightId);
        if (active) setPrompt(next?.visible(() => localStorage) ? next : null);
      } catch {
        if (active) setPrompt(null);
      } finally {
        loading = false;
      }
    };
    void update();
    const timer = window.setInterval(update, 30_000);
    document.addEventListener('visibilitychange', update);
    window.addEventListener('focus', update);
    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', update);
      window.removeEventListener('focus', update);
    };
  }, [nightId, owner]);

  if (!prompt) return null;
  return (
    <aside className="memory-invite row-between">
      <strong role="status">Add a photo to tonight’s Memories?</strong>
      <div className="row">
        <Link className="button button-primary" href={`/night/${nightId}/photos`}>
          <Camera size={18} aria-hidden="true" /> Add a photo
        </Link>
        <Button
          type="button"
          variant="ghost"
          onClick={() => {
            prompt.dismiss(() => localStorage);
            setPrompt(null);
          }}
        >
          Not now
        </Button>
      </div>
    </aside>
  );
}
