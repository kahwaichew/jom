/** Brand shimmer placeholder. Size and shape come from className. */
export function Skeleton({ className = "", onLime = false }: { className?: string; onLime?: boolean }) {
  return <div aria-hidden="true" className={`${onLime ? "shimmer-on-lime" : "shimmer"} rounded-[18px] ${className}`} />;
}

/** A card-shaped placeholder: picture band, title and two lines. */
export function CardSkeleton({ className = "", media = true }: { className?: string; media?: boolean }) {
  return (
    <div aria-hidden="true" className={`overflow-hidden rounded-[18px] bg-card shadow-[0_0_0_1px_var(--color-line)] ${className}`}>
      {media && <div className="shimmer h-40 w-full" />}
      <div className="grid gap-2.5 p-4">
        <div className="shimmer h-5 w-2/3 rounded-full" />
        <div className="shimmer h-3.5 w-1/2 rounded-full" />
        <div className="shimmer h-3.5 w-5/6 rounded-full" />
      </div>
    </div>
  );
}

/** Screen-reader announcement for a loading region. */
export function LoadingLabel({ text = "Loading" }: { text?: string }) {
  return (
    <span role="status" className="sr-only">
      {text}…
    </span>
  );
}
