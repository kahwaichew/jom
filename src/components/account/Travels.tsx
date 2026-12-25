import { GroupTitle } from "@/components/account/settings";
import { creatorBadges, finishedTrips, stamps, travelBadges } from "@/lib/badges/badges";
import { groupStore, publicPlanStore, requestStores } from "@/lib/store";
import { BadgeGrid } from "./BadgeGrid";

const INKS = ["#c2410c", "#3b5bdb", "#9c36b5", "#0f7f70", "#b8306b", "#4d7c0f"];

/** Passport stamps and badges, shown on Me. */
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
    <section aria-label="Your travels" className="grid gap-6">
      <div>
        <GroupTitle>Countries visited: {passport.length}</GroupTitle>
        <div className="mt-2 rounded-[18px] bg-card p-4 shadow-[0_0_0_1px_var(--color-line)]">
          {passport.length ? (
            <ul className="flex flex-wrap gap-3">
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
            <p className="text-sm text-mute">Your first stamp arrives when a trip you planned with Jom is over.</p>
          )}
        </div>
      </div>
      <div>
        <GroupTitle>
          Badges: {badges.filter((b) => b.earned).length} of {badges.length}
        </GroupTitle>
        <BadgeGrid badges={badges} />
        <p className="mt-2 hidden px-1 text-xs text-mute md:block">Counted from finished trips, as planned. Jom doesn&apos;t track where you go.</p>
      </div>
    </section>
  );
}
