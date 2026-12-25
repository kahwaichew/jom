import { BadgeIcon } from "@/components/public/badge-look";
import { creatorBadges, finishedTrips, stamps, travelBadges } from "@/lib/badges/badges";
import { groupStore, publicPlanStore, requestStores } from "@/lib/store";

const INKS = ["#c2410c", "#3b5bdb", "#9c36b5", "#0f7f70", "#b8306b", "#4d7c0f"];

/** Passport stamps and badges, on Me > Stamps and badges. */
export async function Travels({ userId }: { userId: string }) {
  const { trips: repo } = await requestStores();
  const groups = await groupStore();
  const joinedIds = await groups.sharedTripIds(userId).catch(() => []);
  const [own, joined, stats] = await Promise.all([
    repo.listByOwner(userId),
    Promise.all(joinedIds.map((id) => repo.get(id).catch(() => null))),
    (await publicPlanStore()).authorStats(userId).catch(() => ({ plans: 0, likes: 0, copies: 0 })),
  ]);
  const finished = finishedTrips([...own, ...joined.filter((t) => t !== null)], new Date().toISOString().slice(0, 10));
  const passport = stamps(finished);
  const badges = [...travelBadges(finished), ...creatorBadges(stats)].sort((a, b) => Number(b.earned) - Number(a.earned));
  const names = new Intl.DisplayNames("en", { type: "region" });
  const countryName = (code: string) => {
    try {
      return names.of(code) ?? code;
    } catch {
      return code;
    }
  };
  return (
    <section aria-label="Your travels" className="mt-6 grid gap-6">
      <div className="rounded-[18px] bg-card p-4 shadow-[0_0_0_1px_var(--color-line)]">
        <h2 className="font-extrabold">
          Countries visited <span className="text-mute">{passport.length}</span>
        </h2>
        {passport.length ? (
          <ul className="mt-3 flex flex-wrap gap-3">
            {passport.map((s, i) => (
              <li
                key={s.country}
                className="min-w-24 max-w-40 rounded-[14px] border-2 border-dashed px-3 py-2 text-center"
                style={{ borderColor: INKS[i % INKS.length], transform: `rotate(${i % 2 ? 2 : -2}deg)` }}
              >
                <b className="block text-lg tracking-wider" style={{ color: INKS[i % INKS.length] }}>
                  {s.country}
                </b>
                <b className="block text-xs">{countryName(s.country)}</b>
                <span className="block truncate text-xs text-mute">{s.cities.join(", ")}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-1 text-sm text-mute">Your first stamp arrives when a trip you planned with Jom is over.</p>
        )}
      </div>
      <div>
        <h2 className="font-extrabold">
          Your badges{" "}
          <span className="text-mute">
            {badges.filter((b) => b.earned).length} of {badges.length}
          </span>
        </h2>
        <ul className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-3">
          {badges.map((b) => (
            <li key={b.id} className="flex flex-col gap-2 rounded-[18px] bg-card p-3 shadow-[0_0_0_1px_var(--color-line)]">
              <BadgeIcon id={b.id} earned={b.earned} />
              <div>
                <b className="block text-sm leading-tight">{b.name}</b>
                <span className="text-xs text-mute">{b.how}</span>
              </div>
              <span className={`mt-auto text-xs font-bold ${b.earned ? "text-lime-text" : "text-mute"}`}>{b.earned ? "Earned" : `${b.have} of ${b.goal}`}</span>
            </li>
          ))}
        </ul>
        <p className="mt-2 text-xs text-mute">Travel badges and stamps count finished trips, from what was planned. Jom doesn&apos;t track where you go.</p>
      </div>
    </section>
  );
}
