import Link from "next/link";

export function ComingSoon({ title, body, phase }: { title: string; body: string; phase: string }) {
  return (
    <section className="mt-6 rounded-[18px] bg-card p-6 shadow-[0_0_0_1px_var(--color-line)]">
      <span className="rounded-full bg-lime-soft px-2.5 py-1 text-xs font-bold text-lime-text">{phase}</span>
      <h2 className="mt-3 text-xl font-extrabold">{title}</h2>
      <p className="mt-1 max-w-prose text-sm text-mute">{body}</p>
      <Link href="/trips/new" className="mt-4 inline-flex h-11 items-center rounded-[14px] bg-lime px-4 font-extrabold text-forest">
        Plan a trip now
      </Link>
    </section>
  );
}
