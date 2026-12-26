import type { ReactNode } from 'react';

export function Skeleton({ rows = 3, label }: { rows?: number; label: string }) {
  return (
    <div role="status" aria-label={label} className="space-y-3 py-2">
      {Array.from({ length: rows }, (_, i) => <div key={i} className="h-10 animate-pulse rounded bg-line/60" />)}
    </div>
  );
}
export const Empty = ({ children }: { children: ReactNode }) => <p className="py-8 text-center text-soft">{children}</p>;
export const ErrorNote = ({ children }: { children: ReactNode }) =>
  <p role="alert" className="rounded border border-ball/40 bg-ball/10 px-3 py-2 text-sm text-ball">{children}</p>;
export const primaryButton = 'min-h-11 rounded bg-pitch px-4 font-semibold text-white hover:bg-pitch/90 disabled:opacity-50';
export const plainButton = 'min-h-11 rounded border border-line bg-card px-4 font-semibold hover:border-pitch disabled:opacity-50';
export const field = 'min-h-11 w-full rounded border border-soft/50 bg-white px-3';
