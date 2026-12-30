'use client';

import Link from 'next/link';
import DynamicBackground from './DynamicBackground';
import { usePathname } from 'next/navigation';
import { useState, useEffect, type ReactNode } from 'react';

type Viewport = { open: boolean; scale: number | null };

export default function MobileLayoutWrapper({ children }: { children: ReactNode }) {
  const path = usePathname();
  const ann = path === '/ann' || path.startsWith('/ann/');
  const [motion, setMotion] = useState(false);
  const [view, setView] = useState<Viewport | null>(null);

  useEffect(() => {
    const landscape = window.matchMedia('(orientation: landscape)');
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => {
      setMotion(!document.hidden && !reduced.matches);
      // Keep the desktop workspace usable on short landscape displays. A
      // minimum scale keeps the controls legible, with scrolling below it.
      const open = landscape.matches;
      const scale = Math.max(0.7, Math.min(1, window.innerWidth / 1080, window.innerHeight / 630));
      setView((previous) => {
        const nextScale = open ? scale : (previous?.scale ?? null);
        if (previous?.open === open && previous.scale === nextScale) return previous;
        return { open, scale: nextScale };
      });
    };
    sync();
    landscape.addEventListener('change', sync);
    reduced.addEventListener('change', sync);
    document.addEventListener('visibilitychange', sync);
    window.addEventListener('resize', sync);
    return () => {
      landscape.removeEventListener('change', sync);
      reduced.removeEventListener('change', sync);
      document.removeEventListener('visibilitychange', sync);
      window.removeEventListener('resize', sync);
    };
  }, []);

  if (!view) {
    return <div className="flex h-full items-center justify-center text-slate-400">Loading...</div>;
  }

  // Don't start the studio from a direct portrait visit. Once mounted, leave
  // the same component in place across rotations so unsaved work survives.
  return (
    <>
      {view.open && motion && <DynamicBackground />}
      {view.scale !== null && (
        <div
          className="h-full overflow-auto"
          data-studio-viewport
          inert={!view.open}
          style={{ visibility: view.open ? 'visible' : 'hidden' }}
        >
          <div
            className="h-full overflow-hidden"
            data-ann-layout-wrapper={ann ? true : undefined}
            data-studio-canvas
            style={{
              zoom: view.scale,
              minWidth: 810,
              minHeight: ann ? 548 : 584,
            }}
          >
            {children}
          </div>
        </div>
      )}
      {!view.open && (
        <section
          data-rotate-studio
          className="absolute inset-0 flex flex-col items-center justify-center gap-5 bg-[#060a12] px-6 text-center text-slate-100"
        >
          <svg
            width="54"
            height="54"
            viewBox="0 0 24 24"
            fill="none"
            stroke="var(--accent-primary)"
            strokeWidth="1.2"
            aria-hidden="true"
          >
            <rect x="2.75" y="11.25" width="18.5" height="10" rx="2" />
            <path d="M18 14.5V18M19.5 8A8.6 8.6 0 0 0 6 5.5M6 2v4.5h4.5" />
          </svg>
          <h1 className="text-2xl font-semibold">{ann ? 'Neural Network Studio' : 'Cluster Studio'}</h1>
          <p role="status" className="max-w-xs leading-relaxed text-slate-300">
            Rotate to landscape or use a desktop to {view.scale === null ? 'open' : 'resume'} this studio.
          </p>
          <Link
            className="flex min-h-11 items-center text-cyan-300 underline"
            prefetch={false}
            href="/#studios"
          >
            Back to Music Cluster
          </Link>
        </section>
      )}
    </>
  );
}
