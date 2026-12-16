import { type ReactNode } from 'react';
import { QuickLogShell } from '@/features/quick-log/shell';
import { PwaRuntimeProvider } from '@/features/install/pwa-runtime';
export default function QuickLayout({ children }: { children: ReactNode }) {
  return (
    <PwaRuntimeProvider>
      <QuickLogShell>{children}</QuickLogShell>
    </PwaRuntimeProvider>
  );
}
