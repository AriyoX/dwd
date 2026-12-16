import type { ReactNode } from 'react';
import Link from 'next/link';
import { Wordmark } from '@/components/layout/wordmark';

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <main className="auth-shell" id="main-content">
      <aside className="auth-aside">
        <Wordmark />
        <div className="auth-photo" aria-hidden="true" />
      </aside>
      <div className="auth-main">
        <div className="auth-mobile-brand">
          <Wordmark />
          <Link className="text-link small" href="/events">
            Events
          </Link>
        </div>
        <nav className="auth-desktop-nav" aria-label="Site navigation">
          <Link href="/">Home</Link>
          <Link href="/events">Events</Link>
        </nav>
        <div className="auth-form-wrap">{children}</div>
        <footer className="auth-footer">
          <span>For adults 18+</span>
          <nav aria-label="Legal">
            <Link href="/privacy">Privacy</Link>
            <Link href="/terms">Terms</Link>
          </nav>
        </footer>
      </div>
    </main>
  );
}
