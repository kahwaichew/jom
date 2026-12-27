import type { PlanStop } from "@/lib/domain/schemas";
import { haversineM } from "@/lib/maps/geo";
import { fold } from "@/lib/plan-notes";

/**
 * Photos for the guide, from Wikimedia Commons and Wikipedia (ADR 0030): free,
 * no key, and licensed for reuse in a file as long as the author is named.
 * Google's photos cannot be used here, because its terms do not allow storing them.
 */
export interface GuidePhoto {
  /** Thumbnail, JPEG or PNG. */
  url: string;
  width: number;
  height: number;
  title: string;
  author: string;
  license: string;
  page: string;
  /** How Commons reviewers rated it: 2 for featured pictures, 1 for quality and valued images, 0 for the rest. */
  rating: 0 | 1 | 2;
  /** Printed under the photo: the dish it shows. */
  caption?: string;
}

const COMMONS = "https://commons.wikimedia.org/w/api.php";
const WIKIPEDIA = "https://en.wikipedia.org/w/api.php";
/** One of the sizes Wikimedia keeps ready-made. Three photos across the page print sharply at this width. */
const THUMB = 500;
const COVER = 1280;
const MONTH_S = 30 * 24 * 60 * 60;
const TIMEOUT_MS = 6000;
const MAX_WAIT_S = 8;

/** Wikimedia asks apps to name themselves and a way to reach them (Chew approved the site address, Dec 23). */
const headers = (): Record<string, string> => ({ "User-Agent": `Jom/1.0 (${process.env.NEXT_PUBLIC_SITE_URL || "https://jom.global"})` });
/** Requests without an account are counted per server address, which hosts share with other apps; a free token gives Jom its own, larger allowance. */
const apiHeaders = () => ({ ...headers(), ...(process.env.WIKIMEDIA_ACCESS_TOKEN ? { Authorization: `Bearer ${process.env.WIKIMEDIA_ACCESS_TOKEN}` } : {}) });

type Meta = Partial<Record<"Artist" | "LicenseShortName" | "Assessments", { value?: string }>>;
type FilePage = {
  title: string;
  imageinfo?: { thumburl?: string; width?: number; height?: number; mime?: string; descriptionurl?: string; extmetadata?: Meta }[];
};
type ArticlePage = { title: string; description?: string; extract?: string; pageimage?: string; coordinates?: { lat: number; lon: number }[] };
type Answer<T> = { pages?: T[]; normalized?: { from: string; to: string }[]; redirects?: { from: string; to: string }[] };

/**
 * One guide's requests to Wikimedia. It allows a few hundred requests an hour,
 * so answers are cached for a month, and once it says "too many" twice the rest
 * of the guide's lookups are skipped rather than kept waiting.
 */
class Wikimedia {
  busy = false;
  /** `patient`: wait and ask once more when told to slow down. A PDF can wait, a page can't. `stopAt`: ask nothing new after this time. */
  constructor(private readonly opts: { patient: boolean; stopAt?: number } = { patient: true }) {}
  async query<T>(base: string, params: Record<string, string>): Promise<Answer<T>> {
    const url = `${base}?${new URLSearchParams({ action: "query", format: "json", formatversion: "2", ...params })}`;
    for (let attempt = 0; attempt < 2 && !this.busy; attempt++) {
      if (this.opts.stopAt && Date.now() > this.opts.stopAt) return {};
      try {
        const res = await fetch(url, { headers: apiHeaders(), signal: AbortSignal.timeout(TIMEOUT_MS), next: { revalidate: MONTH_S } });
        if (res.ok) return ((await res.json()) as { query?: Answer<T> }).query ?? {};
        if (res.status !== 429) return {};
        const wait = Number(res.headers.get("retry-after") ?? 1);
        if (!this.opts.patient || attempt === 1 || !(wait <= MAX_WAIT_S)) this.busy = true;
        else await new Promise((r) => setTimeout(r, wait * 1000));
      } catch {
        return {};
      }
    }
    return {};
  }
}

const FILE_INFO = { prop: "imageinfo", iiprop: "url|size|mime|extmetadata", iiextmetadatafilter: "Artist|LicenseShortName|Assessments", iiurlwidth: String(THUMB) };

/** Words that say what kind of place it is, not which one. */
const GENERIC = new Set(
  "the of and at in on a de la le street road rd st avenue temple pagoda shrine church cathedral mosque museum gallery park garden gardens beach bridge market night square plaza tower building old town ancient city village mountain hill hills lake river island station mall centre center palace castle view point viewpoint district area cafe coffee restaurant".split(" "),
);

/** Does a photo or article title name this place? City words alone never count ("Shanghai at night" is not the Shanghai Museum). */
export function namesPlace(title: string, place: { name: string; localName?: string }, cities: string[]): boolean {
  const text = ` ${fold(title.replace(/^File:/, "").replace(/\.\w+$/, ""))} `;
  const local = place.localName ? fold(place.localName) : "";
  if (local.length >= 2 && text.includes(local)) return true;
  const name = fold(place.name.replace(/\([^)]*\)/g, " "));
  if (name.length >= 5 && text.includes(` ${name} `)) return true;
  const skip = new Set(cities.flatMap((c) => fold(c).split(" ")));
  const words = name.split(" ").filter((w) => w && !GENERIC.has(w) && !skip.has(w));
  return words.some((w) => w.length >= 4) && words.every((w) => text.includes(` ${w} `));
}

const plain = (html = "") =>
  html
    .replace(/<[^>]*>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&\w+;/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** A usable photo, or null: a real picture, big enough, with a licence that allows reuse. */
export function toPhoto(p: FilePage): GuidePhoto | null {
  const i = p.imageinfo?.[0];
  const license = plain(i?.extmetadata?.LicenseShortName?.value);
  if (!i?.thumburl || !i.width || !i.height || i.mime !== "image/jpeg") return null;
  if (i.width < THUMB || i.height < 300 || i.width / i.height > 2.6 || i.height / i.width > 2) return null;
  if (!/^(cc0|cc by(-sa)?\b|public domain|pd\b)/i.test(license) || /\b(nc|nd)\b/i.test(license)) return null;
  if (/\b(map|plan|logo|diagram|sign|plaque|ticket|menu|coat of arms)\b/i.test(p.title)) return null;
  const assessed = i.extmetadata?.Assessments?.value ?? "";
  return {
    url: i.thumburl,
    width: i.width,
    height: i.height,
    title: p.title.replace(/^File:/, "").replace(/\.\w+$/, "").replace(/_/g, " "),
    author: plain(i.extmetadata?.Artist?.value).slice(0, 80) || "Unknown author",
    license,
    page: i.descriptionurl ?? "https://commons.wikimedia.org",
    rating: /featured|pot[dy]/.test(assessed) ? 2 : /quality|valued/.test(assessed) ? 1 : 0,
  };
}

/** The same photo at another of Wikimedia's ready-made widths, or as it is when the original is smaller. */
export const atWidth = (p: GuidePhoto, width: 960 | 1280): string => (p.width > width ? p.url.replace(`/${THUMB}px-`, `/${width}px-`) : p.url);
export const coverSize = (p: GuidePhoto): string => atWidth(p, COVER);

const FOOD = /\b(dish|food|soup|noodles?|bread|cuisine|dessert|snack|sandwich|pastry|cake|drink|beverage|dumplings?|rice|salad|sauce|pancake|sausage|stew|curry|cheese|tea|coffee|confectionery|seafood|sushi|pizza|pasta|bun|roll|hot ?pot|barbecue|delicacy)\b/i;

/** Runs jobs a few at a time: Wikimedia asks for few parallel requests. */
export async function pooled<T, R>(items: T[], size: number, run: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(size, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await run(items[i]);
      }
    }),
  );
  return out;
}

const chunks = <T>(list: T[], n: number) => Array.from({ length: Math.ceil(list.length / n) }, (_, i) => list.slice(i * n, i * n + n));

/** Wikipedia articles by title, following redirects ("Bánh xèo" to "Banh xeo"). Keyed by the title asked for. */
async function articles(wiki: Wikimedia, titles: string[]): Promise<Map<string, ArticlePage>> {
  const out = new Map<string, ArticlePage>();
  for (const part of chunks([...new Set(titles)], 50)) {
    const q = await wiki.query<ArticlePage>(WIKIPEDIA, { titles: part.join("|"), redirects: "1", prop: "pageimages|description|coordinates", piprop: "name", pilimit: "50", pilicense: "free", colimit: "50" });
    for (const asked of part) {
      const page = answerFor(q, asked);
      if (page?.pageimage) out.set(asked, page);
    }
  }
  return out;
}

function answerFor(q: Answer<ArticlePage>, asked: string): ArticlePage | undefined {
  const normal = q.normalized?.find((n) => n.from === asked)?.to ?? asked;
  const title = q.redirects?.find((r) => r.from === normal)?.to ?? normal;
  return q.pages?.find((p) => p.title === title);
}

const fileName = (n: string) => n.replace(/^File:/, "").replace(/_/g, " ");

/** Commons files by name, checked for size and licence. */
async function filesByName(wiki: Wikimedia, names: string[]): Promise<Map<string, GuidePhoto>> {
  const out = new Map<string, GuidePhoto>();
  for (const part of chunks([...new Set(names)], 50)) {
    for (const p of (await wiki.query<FilePage>(COMMONS, { ...FILE_INFO, titles: part.map((n) => `File:${n}`).join("|") })).pages ?? []) {
      const photo = toPhoto(p);
      if (photo) out.set(fileName(p.title), photo);
    }
  }
  return out;
}

const MAX_PER_PLACE = 3;
/** Wikipedia puts a beach or a mountain at its middle, which can be some way from where the map puts it. */
const SAME_PLACE_KM = 5;
/** Titles that can be sent in one request: "|" separates them and brackets are not allowed. */
const askable = (t: string) => t.replace(/\([^)]*\)/g, " ").replace(/[|[\]{}<>#]/g, " ").replace(/\s+/g, " ").trim();

type Sight = Pick<PlanStop, "kind" | "place">;
const sightsOf = <S extends Sight>(stops: S[]) => stops.filter((s) => s.kind === "visit" && (s.place.location.lat !== 0 || s.place.location.lng !== 0));

/** The photo that leads a sight's article, or "". The article must be about something at that spot: many places share a name. */
function leadOfSight(pages: Map<string, ArticlePage>, s: Sight): string {
  const page = pages.get(askable(s.place.name));
  return page && isAt(page, s) ? fileName(page.pageimage!) : "";
}

function isAt(page: ArticlePage, s: Sight): boolean {
  const at = page.coordinates?.[0];
  return Boolean(at) && haversineM(s.place.location, { lat: at!.lat, lng: at!.lon }) <= SAME_PLACE_KM * 1000;
}

const BACKGROUND_CHARS = 700;
const BACKGROUND_WAIT_MS = 8000;

/**
 * The start of each sight's Wikipedia article, by provider place id, so that
 * the guide's history is not from Claude's memory alone. One request per 20
 * sights. Sights without an article there are left out.
 */
export async function findBackground(stops: PlanStop[]): Promise<Map<string, string>> {
  const wiki = new Wikimedia({ patient: true, stopAt: Date.now() + BACKGROUND_WAIT_MS });
  const out = new Map<string, string>();
  const sights = sightsOf(stops).filter((s) => askable(s.place.name));
  for (const part of chunks(sights, 20)) {
    const titles = [...new Set(part.map((s) => askable(s.place.name)))];
    const q = await wiki.query<ArticlePage>(WIKIPEDIA, { titles: titles.join("|"), redirects: "1", prop: "extracts|coordinates", exintro: "1", explaintext: "1", exlimit: "20", colimit: "50" });
    for (const s of part) {
      const page = answerFor(q, askable(s.place.name));
      if (page?.extract && isAt(page, s)) out.set(s.place.providerPlaceId, page.extract.replace(/\s+/g, " ").trim().slice(0, BACKGROUND_CHARS));
    }
  }
  return out;
}

const NEAR_LIMIT = 50;

/**
 * Photos taken near a sight and named after it. With `best`, a famous sight
 * (one with more photos around it than one answer holds) is searched again for
 * those Commons reviewers picked out as good.
 */
async function photosNear(wiki: Wikimedia, s: Sight, cities: string[], best?: Wikimedia): Promise<GuidePhoto[]> {
  const at = `${s.place.location.lat}|${s.place.location.lng}`;
  const { pages: files = [] } = await wiki.query<FilePage>(COMMONS, { ...FILE_INFO, generator: "geosearch", ggsnamespace: "6", ggscoord: at, ggsradius: "1000", ggslimit: String(NEAR_LIMIT) });
  const usable = (list: FilePage[]) => list.filter((f) => namesPlace(f.title, s.place, cities)).flatMap((f) => toPhoto(f) ?? []);
  const near = usable(files);
  if (!best || files.length < NEAR_LIMIT || near.filter((p) => p.rating > 0).length >= MAX_PER_PLACE) return near;
  const search = `nearcoord:1km,${at.replace("|", ",")} incategory:"Quality images|Featured pictures on Wikimedia Commons"`;
  const { pages: picked = [] } = await best.query<FilePage>(COMMONS, { ...FILE_INFO, generator: "search", gsrnamespace: "6", gsrsearch: search, gsrlimit: String(NEAR_LIMIT) });
  return [...usable(picked), ...near];
}

/**
 * Up to three photos per sight (its Wikipedia photo and ones taken near it and
 * named after it, the most attractive first), and one per dish for places to eat. Whatever fails is left
 * out: a guide without a photo is better than no guide. `busy` says Wikimedia
 * was turning requests away, so trying again later may find more.
 */
export async function findPhotos(stops: PlanStop[], cities: string[]): Promise<{ found: Map<string, GuidePhoto[]>; busy: boolean }> {
  const wiki = new Wikimedia();
  const sights = sightsOf(stops);
  const meals = stops.filter((s) => s.kind === "meal" && s.dishes?.length);
  const pages = await articles(wiki, [...sights.map((s) => askable(s.place.name)), ...meals.flatMap((s) => s.dishes!.slice(0, 3).map(askable))].filter(Boolean));

  /** "Duck" is a bird and "Turkey" a country: only articles about food count. */
  const leadOfDish = (dish: string) => {
    const page = pages.get(askable(dish));
    return page && FOOD.test(page.description ?? "") ? fileName(page.pageimage!) : "";
  };
  const leads = await filesByName(wiki, [...sights.map((s) => leadOfSight(pages, s)), ...meals.flatMap((s) => s.dishes!.slice(0, 3).map(leadOfDish))].filter(Boolean));

  // Looking for better photos is a bonus: when that is refused, the guide is not missing any.
  const best = new Wikimedia({ patient: false });
  const near = await pooled(sights, 3, (s) => photosNear(wiki, s, cities, best));

  const used = new Set<string>();
  const take = (list: (GuidePhoto | undefined)[]) => {
    const out: GuidePhoto[] = [];
    for (const p of list) {
      if (!p || used.has(p.page) || out.length >= MAX_PER_PLACE) continue;
      used.add(p.page);
      out.push(p);
    }
    return out;
  };
  const found = new Map<string, GuidePhoto[]>();
  const keep = (s: PlanStop, photos: GuidePhoto[]) => void (photos.length && found.set(s.place.providerPlaceId, photos));
  sights.forEach((s, i) => keep(s, take(attractive(leads.get(leadOfSight(pages, s)), near[i]))));
  for (const s of meals) {
    keep(
      s,
      take(
        s.dishes!.slice(0, 3).map((d) => {
          const p = leads.get(leadOfDish(d));
          return p && { ...p, caption: d };
        }),
      ),
    );
  }
  return { found, busy: wiki.busy };
}

/** A page shows drawn covers rather than wait longer than this for photos. */
const COVERS_WAIT_MS = 5000;
/** With fewer article photos than this to choose from, look for others taken at the plan's sights. */
const ENOUGH = 3;

/**
 * Photos that could be a plan's cover, for several plans at once: the lead
 * photos of the articles about its sights, and when those are few, photos taken
 * at some of its sights. Two to five requests a plan, then cached for a month.
 */
export async function coverChoices(plans: { stops: Pick<PlanStop, "kind" | "place">[]; cities: string[] }[]): Promise<GuidePhoto[][]> {
  const wiki = new Wikimedia({ patient: false, stopAt: Date.now() + COVERS_WAIT_MS });
  return pooled(plans, 4, async ({ stops, cities }) => {
    const sights = [...new Map(sightsOf(stops).map((s) => [s.place.providerPlaceId, s])).values()];
    if (!sights.length) return [];
    const pages = await articles(wiki, sights.map((s) => askable(s.place.name)).filter(Boolean));
    const names = sights.map((s) => leadOfSight(pages, s)).filter(Boolean);
    const found = names.length ? [...(await filesByName(wiki, names)).values()].filter(fitsCover) : [];
    for (const s of sights.slice(0, ENOUGH)) {
      if (found.length >= ENOUGH) break;
      found.push(...spread((await photosNear(wiki, s, cities)).filter(fitsCover)).slice(0, 2));
    }
    return [...new Map(found.map((p) => [p.page, p])).values()];
  });
}

const DULL = /\b(parking|car park|toilets?|restrooms?|construction|bus stop|buses|entrance gate|ticket office|panorama)\b/i;
/** Wide enough to fill a banner sharply, and not of the car park. */
const fitsCover = (p: GuidePhoto) => p.width >= 960 && p.width / p.height >= 1.2 && !DULL.test(p.title);

/**
 * Best first: featured pictures, then the photo Wikipedia leads with, then
 * other rated ones, then the rest with big landscapes ahead. Dull ones go last.
 */
function attractive(lead: GuidePhoto | undefined, near: GuidePhoto[]): GuidePhoto[] {
  const score = (p: GuidePhoto) => {
    if (DULL.test(p.title)) return -1;
    if (p.rating === 2) return 4;
    if (p.page === lead?.page) return 3;
    return p.rating === 1 ? 2 : p.width >= 1600 && p.width > p.height ? 1 : 0;
  };
  return [...(lead ? [lead] : []), ...spread(near)].sort((a, b) => score(b) - score(a));
}

/** Different photographers first, so three photos are not three frames of one shot. */
function spread(files: GuidePhoto[]): GuidePhoto[] {
  const seen = new Set<string>();
  const first: GuidePhoto[] = [];
  const rest: GuidePhoto[] = [];
  for (const f of files) (seen.has(f.author) ? rest : (seen.add(f.author), first)).push(f);
  return [...first, ...rest];
}

/** Vercel functions answer with a few MB at most, and people send guides over chat. */
export const MAX_PHOTO_BYTES = 3_600_000;

export type LoadedPhoto = GuidePhoto & { data: Buffer };

/** Downloads a photo. Null when it is missing or not a JPEG. */
async function load(photo: GuidePhoto, url = photo.url): Promise<LoadedPhoto | null> {
  try {
    const res = await fetch(url, { headers: headers(), signal: AbortSignal.timeout(TIMEOUT_MS), next: { revalidate: MONTH_S } });
    if (!res.ok) return null;
    const data = Buffer.from(await res.arrayBuffer());
    return data[0] === 0xff && data[1] === 0xd8 ? { ...photo, data } : null;
  } catch {
    return null;
  }
}

/** Downloads the cover, then every place's first photo, then second and third ones while there is room. */
export async function loadPhotos(found: Map<string, GuidePhoto[]>, order: PlanStop[]): Promise<{ cover: LoadedPhoto | null; places: Map<string, LoadedPhoto[]> }> {
  // The cover: the best rated wide photo of any sight, the earliest in the trip when several are as good.
  const wide = order.filter((s) => s.kind === "visit").flatMap((s) => found.get(s.place.providerPlaceId) ?? []).filter((p) => p.width >= p.height);
  const pick = [...wide].sort((a, b) => Number(fitsCover(b)) - Number(fitsCover(a)) || b.rating - a.rating)[0];
  const cover = pick ? ((await load(pick, coverSize(pick))) ?? (await load(pick))) : null;
  let left = MAX_PHOTO_BYTES - (cover?.data.length ?? 0);
  const places = new Map<string, LoadedPhoto[]>();
  for (let round = 0; round < MAX_PER_PLACE; round++) {
    const wanted = order.flatMap((s) => {
      const p = found.get(s.place.providerPlaceId)?.[round];
      return p ? [{ id: s.place.providerPlaceId, p }] : [];
    });
    const got = left > 0 ? await pooled(wanted, 6, async ({ id, p }) => ({ id, photo: await load(p) })) : [];
    for (const { id, photo } of got) {
      if (!photo || photo.data.length > left) continue;
      left -= photo.data.length;
      places.set(id, [...(places.get(id) ?? []), photo]);
    }
  }
  return { cover, places };
}
