// Instant loading skeleton shown while a page's data loads, so
// navigation reacts immediately instead of leaving the old page
// frozen for seconds. Shape mirrors the real pages: a title row,
// then white cards with rows. Flat gray blocks, no effects.

function Bar({ className }: { className: string }) {
  return <div className={`rounded bg-gray-200 ${className}`} />;
}

export function PageSkeleton({ cards = 3 }: { cards?: number }) {
  return (
    <div aria-hidden="true" className="animate-pulse">
      <Bar className="h-8 w-56 max-w-full" />
      <Bar className="mt-2 h-4 w-40 max-w-full" />
      {Array.from({ length: cards }).map((_, i) => (
        <div
          key={i}
          className="mt-4 rounded border border-[#cfe3d8] bg-white p-4 sm:p-5"
        >
          <Bar className="h-5 w-44 max-w-full" />
          <Bar className="mt-4 h-4 w-full" />
          <Bar className="mt-2 h-4 w-5/6" />
          <Bar className="mt-2 h-4 w-2/3" />
        </div>
      ))}
      <span className="sr-only">Loading…</span>
    </div>
  );
}
