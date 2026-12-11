import type { Metadata } from 'next';
import { QuickLogMove } from '@/features/quick-log/move';

export const metadata: Metadata = { title: 'Move your logs' };

export default function QuickLogMovePage() {
  return <QuickLogMove />;
}
