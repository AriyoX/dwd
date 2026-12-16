'use client';

import { useState } from 'react';
import { Download, Smartphone } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useLegacySite } from '@/features/quick-log/move-link';
import { usePwaRuntime } from './pwa-runtime';

export function InstallOptions({ forNotifications = false }: { forNotifications?: boolean }) {
  const runtime = usePwaRuntime();
  const legacy = useLegacySite();
  const [pending, setPending] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const mobile = runtime.platform === 'ios' || runtime.platform === 'android';
  if (!runtime.ready) return null;
  if (legacy)
    return (
      <a className="text-link" href="/quick-log/move">
        Move your logs to dwd.ug before installing
      </a>
    );
  return (
    <div className="stack install-options">
      {mobile ? (
        <a className="button button-secondary" href="dwd://quick-log">
          <Smartphone size={18} aria-hidden="true" /> Open the installed dwd app
        </a>
      ) : (
        <div className="stack small">
          <strong>Use dwd on your phone</strong>
          <p>
            Open dwd.ug in Safari on iPhone or Chrome on Android. Choose Add to Home Screen from
            Share or the browser menu.
          </p>
        </div>
      )}
      {runtime.installed || accepted ? (
        <p className="small" role="status">
          dwd is installed. Open it from the app icon.
        </p>
      ) : runtime.installation === 'installable' || pending ? (
        <Button
          type="button"
          disabled={pending}
          onClick={async () => {
            setPending(true);
            const result = await runtime.install();
            setPending(false);
            if (result === 'accepted') setAccepted(true);
            if (result === 'dismissed') runtime.dismissInstall();
          }}
        >
          <Download size={18} aria-hidden="true" /> Install dwd
        </Button>
      ) : (
        <div className="stack small">
          <strong>Install the web app</strong>
          <ol className="compact-list">
            {runtime.manualInstructions.map((step) => (
              <li key={step}>{step}</li>
            ))}
            {forNotifications ? (
              <li>Go to Account → Reminders, tap Enable reminders and choose Allow.</li>
            ) : null}
          </ol>
        </div>
      )}
    </div>
  );
}
