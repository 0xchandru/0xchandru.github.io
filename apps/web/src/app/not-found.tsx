import Link from 'next/link';
import { StarfieldCanvas } from '@/components/legacy/StarfieldCanvas';

export default function NotFoundPage() {
  return (
    <>
      <StarfieldCanvas />
      <main className="subpage-shell">
        <div className="subpage-card" style={{ textAlign: 'center' }}>
          <h1>
            404 — <span className="purple-text">Page Not Found</span>
          </h1>
          <p>The requested page does not exist or is no longer published.</p>
          <div style={{ marginTop: '24px' }}>
            <Link href="/" className="btn-resume">
              Return Home
            </Link>
          </div>
        </div>
      </main>
    </>
  );
}
