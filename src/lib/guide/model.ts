import { createHash } from "node:crypto";
import type { PlanStop, Ticket, Trip } from "@/lib/domain/schemas";
import { openInMapUrl } from "@/lib/maps/open-in-app";
import { fold, splitNotes } from "@/lib/plan-notes";
import { addDays } from "@/lib/planner/time";
import { tripLegs } from "@/lib/domain/schemas";
import { LABELS } from "./labels";
import type { LoadedPhoto } from "./photos";
import { dayKey, type GuideLang, type GuideText, type GuideTip, type PrepTopic } from "./types";

/** Everything the PDF prints, in order. No layout here, and no plan logic in the layout. */
export interface GuideModel {
  lang: GuideLang;
  title: string;
  highlights: string;
  dates: string;
  cover: LoadedPhoto | null;
  prep: { topic: PrepTopic; title: string; text: string; foot?: string }[];
  safety: string;
  special: GuideText["special"];
  /** General tips of the plan itself, printed when no guide text was written. */
  general: string[];
  days: GuideDay[];
  credits: { title: string; author: string; license: string; page: string }[];
  hasDishPhotos: boolean;
}
export interface GuideDay {
  day: number;
  label: string;
  date: string;
  theme: string;
  rows: { time: string; text: string; hint: string; kind: "stop" | "ticket" }[];
  places: GuidePlace[];
  notes: string[];
}
export interface GuidePlace {
  id: string;
  name: string;
  about: string;
  story: string;
  dishes: string[];
  inside: { time: string; name: string; note: string; eat: boolean }[];
  tip: GuideTip | null;
  photos: LoadedPhoto[];
  mapUrl: string;
}

const isLunch = (s: PlanStop) => Number(s.start.slice(0, 2)) < 15;

export function buildGuide(trip: Trip, lang: GuideLang, text: GuideText | null, photos: { cover: LoadedPhoto | null; places: Map<string, LoadedPhoto[]> }): GuideModel {
  const plan = trip.plan!;
  const p = trip.preferences;
  const L = LABELS[lang];
  const { byDay, trip: general } = splitNotes(plan);
  const written = (s: PlanStop) => text?.places[s.place.providerPlaceId];
  const legs = tripLegs(p);
  /** The timetable's short name: the guide language's, else the plan's. */
  const short = (s: PlanStop) => written(s)?.name || s.place.name;
  const full = (s: PlanStop) => {
    const own = written(s)?.name;
    if (own && own !== s.place.name) return L.withOriginal(own, s.place.name);
    return s.place.localName && s.place.localName !== s.place.name ? L.withOriginal(s.place.name, s.place.localName) : s.place.name;
  };

  const described = new Set<string>();
  const usedPhotos: LoadedPhoto[] = photos.cover ? [photos.cover] : [];
  const days = plan.days.map((d): GuideDay => {
    const notes = byDay.get(d.day) ?? [];
    const w = text?.days.find((x) => x.day === d.day && x.key === dayKey(d, notes));
    const country = (legs.findLast((l) => l.firstDay <= d.day) ?? legs[0]).country;
    const rows: (GuideDay["rows"][number] & { at: string })[] = d.stops.map((s, i) => ({
      at: s.start,
      time: s.start,
      kind: "stop",
      text:
        s.kind === "stay"
          ? L.labelled(s.stayAction === "check_out" ? L.checkOut : L.checkIn, s.place.name)
          : s.kind === "meal"
            ? L.labelled(isLunch(s) ? L.lunch : L.dinner, short(s))
            : short(s),
      hint: [
        s.travelMin && (i > 0 || s.kind !== "stay") ? L.travel[s.travelMode ?? "transit"](s.travelMin) : "",
        s.hoursChecked === false ? L.checkHours : "",
      ]
        .filter(Boolean)
        .join(" · "),
    }));
    for (const t of p.tickets.filter((t) => t.departAt.slice(0, 10) === d.date)) rows.push({ at: t.departAt.slice(11), ...ticketRow(t, lang) });
    rows.sort((a, b) => a.at.localeCompare(b.at));

    const places = d.stops.flatMap((s): GuidePlace[] => {
      const id = s.place.providerPlaceId;
      if (s.kind === "stay" || described.has(id)) return [];
      described.add(id);
      const t = written(s);
      const mine = photos.places.get(id) ?? [];
      usedPhotos.push(...mine);
      const dishes = t?.dishes.length ? t.dishes : (s.dishes ?? []);
      return [
        {
          id,
          name: full(s),
          about: t?.about || s.note,
          story: t?.story ?? "",
          dishes,
          inside: (s.inside ?? []).map((x, i) => ({ time: x.start, name: t?.inside[i]?.name || x.name, note: t?.inside[i] ? t.inside[i].note : x.note, eat: x.kind === "eat" })),
          tip: t?.tip ?? null,
          // A dish photo is captioned in the guide's language.
          photos: mine.map((ph) => (ph.caption ? { ...ph, caption: dishes[s.dishes?.indexOf(ph.caption) ?? -1] ?? ph.caption } : ph)),
          mapUrl: openInMapUrl(s.place, country).url,
        },
      ];
    });
    return { day: d.day, label: L.day(d.day), date: L.date(d.date), theme: w?.theme || d.theme, rows: rows.map(({ time, text, hint, kind }) => ({ time, text, hint, kind })), places, notes: w?.notes ?? notes };
  });

  // The cover names up to four sights: the first of each day, then more if the trip is short.
  const sights = plan.days.map((d) => [...new Set(d.stops.filter((s) => s.kind === "visit").map(short))]);
  const highlights = [...sights.flatMap((d) => d.slice(0, 1)), ...sights.flatMap((d) => d.slice(1))];
  const seen = new Set<string>();
  return {
    lang,
    title: text?.title || plan.title,
    highlights: [...new Set(highlights)].slice(0, 4).join("  ·  "),
    dates: L.range(p.startDate, addDays(p.startDate, p.days - 1)),
    cover: photos.cover,
    prep: (text?.prep ?? []).map((c) => ({ topic: c.topic, title: L.topics[c.topic], text: c.text, ...(c.topic === "entry" ? { foot: L.entryCheck } : {}) })),
    safety: text?.safety ?? "",
    special: text?.special ?? null,
    general: text ? [] : general,
    days,
    credits: usedPhotos.flatMap(({ title, author, license, page }) => (seen.has(page) ? [] : (seen.add(page), [{ title, author, license, page }]))),
    hasDishPhotos: usedPhotos.some((x) => x.caption),
  };
}

function ticketRow(t: Ticket, lang: GuideLang): GuideDay["rows"][number] {
  const L = LABELS[lang];
  const arrive = t.arriveAt ? (t.arriveAt.slice(0, 10) === t.departAt.slice(0, 10) ? t.arriveAt.slice(11) : `${t.arriveAt.slice(11)}, ${L.date(t.arriveAt.slice(0, 10))}`) : "";
  return { time: t.departAt.slice(11), text: L.labelled(L.ticket[t.mode], `${t.from} → ${t.to}`), hint: arrive ? L.arrives(arrive) : "", kind: "ticket" };
}

/**
 * Where the travellers set off from, read from their flight there: the first
 * flight leaving by the trip's first day, unless it starts in one of the trip's
 * own cities. Empty when the plan has no such flight, and then the Guide tab asks.
 */
export function flightOrigin(trip: Pick<Trip, "preferences">): string {
  const p = trip.preferences;
  const first = p.tickets.filter((t) => t.mode === "flight" && t.departAt.slice(0, 10) <= p.startDate).sort((a, b) => a.departAt.localeCompare(b.departAt))[0];
  if (!first) return "";
  const from = ` ${fold(first.from)} `;
  return tripLegs(p).some((l) => from.includes(` ${fold(l.city)} `)) ? "" : first.from.trim();
}

/** Changes with the plan or the guide's text (null for the basic guide), so a PDF made earlier can be told from a current one. */
export function guideVersion(trip: Pick<Trip, "plan" | "preferences">, text: unknown): string {
  return createHash("sha1").update(JSON.stringify([trip.plan, trip.preferences, text])).digest("hex");
}

/** How the stored text compares with the plan now: places with no text yet, and days that changed since. */
export function staleness(trip: Trip, text: GuideText): number {
  const { byDay } = splitNotes(trip.plan!);
  const missing = new Set(trip.plan!.days.flatMap((d) => d.stops.filter((s) => s.kind !== "stay" && !text.places[s.place.providerPlaceId]).map((s) => s.place.providerPlaceId)));
  const changed = trip.plan!.days.filter((d) => !text.days.some((x) => x.day === d.day && x.key === dayKey(d, byDay.get(d.day) ?? [])));
  return missing.size + changed.length;
}
