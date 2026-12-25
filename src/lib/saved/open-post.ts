import { z } from "zod";
import { findUrl } from "./types";

/** A post's own words, read from its public page. Used for one reading, never stored. */
export type OpenedPost = { title: string; caption: string };

export type OpenResult =
  | { ok: true; post: OpenedPost }
  /**
   * `reason` is for the log: it never holds the link or its share token.
   * `busy`: Jom's own browser allowance is used up, so the post may be fine.
   */
  | { ok: false; reason: string; busy?: boolean };

export type PostOpener = (url: string) => Promise<OpenResult>;

/**
 * The only sites Jom opens (ADR 0035). People type these addresses, so this list
 * is also what stops Jom's server being pointed at private or unrelated ones.
 */
const OPENABLE = [
  "rednote.com",
  "xiaohongshu.com",
  "xhslink.com",
  "instagram.com",
  "instagr.am",
];
const MAX_REDIRECTS = 5;
const MAX_BYTES = 4 * 1024 * 1024;
const TIMEOUT_MS = 10_000;
const MAX_CAPTION = 8000;

/** The link if Jom may open it: a listed site, http(s), no port or sign-in in the address. */
export function openableUrl(raw: string): URL | null {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return null;
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  if (u.port || u.username || u.password) return null;
  const host = u.hostname.toLowerCase();
  return OPENABLE.some((d) => host === d || host.endsWith(`.${d}`)) ? u : null;
}

/**
 * Opens the one post a traveller pasted, as a plain page load that says it is
 * Jom: no sign-in, no retries, no pretending to be a browser. When the site
 * says no, the traveller is asked for screenshots instead.
 */
export async function openPost(
  raw: string,
  fetcher: typeof fetch = fetch,
): Promise<OpenResult> {
  let url = openableUrl(raw);
  if (!url) return { ok: false, reason: "site not on the list" };
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  try {
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const res: Response = await fetcher(url, {
        redirect: "manual",
        cache: "no-store",
        signal,
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; JomLinkReader/1.0)",
          Accept: "text/html",
          "Accept-Language": "en,zh;q=0.8",
        },
      });
      if (res.status >= 300 && res.status < 400) {
        const to: string | null = res.headers.get("location");
        await res.body?.cancel();
        // Every step is checked, so a redirect can't lead off the list.
        url = to ? openableUrl(new URL(to, url).toString()) : null;
        if (!url) return { ok: false, reason: "redirected off the list" };
        continue;
      }
      if (!res.ok) {
        await res.body?.cancel();
        return { ok: false, reason: `status ${res.status}` };
      }
      if (!/text\/html/i.test(res.headers.get("content-type") ?? "")) {
        await res.body?.cancel();
        return { ok: false, reason: "not a web page" };
      }
      const html = await readCapped(res);
      if (html === null) return { ok: false, reason: "page too large" };
      const post = readPostPage(html, url);
      return post
        ? { ok: true, post }
        : { ok: false, reason: `no caption on the page (${pageKind(url)})` };
    }
    return { ok: false, reason: "too many redirects" };
  } catch (e) {
    return {
      ok: false,
      reason: signal.aborted ? "timed out" : `network: ${(e as Error).name}`,
    };
  }
}

async function readCapped(res: Response): Promise<string | null> {
  const reader = res.body?.getReader();
  if (!reader) return "";
  const decoder = new TextDecoder();
  let bytes = 0;
  let out = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return out + decoder.decode();
    bytes += value.byteLength;
    if (bytes > MAX_BYTES) {
      await reader.cancel();
      return null;
    }
    out += decoder.decode(value, { stream: true });
  }
}

const REDNOTE_POST =
  /^\/(?:explore|discovery\/item|search_result|user\/profile\/[^/]+)\/([0-9a-f]{24})\/?$/i;
const INSTAGRAM_POST = /^\/(?:[^/]+\/)?(?:p|reel|reels|tv)\/[\w-]+\/?$/;

const isRedNote = (url: URL) =>
  /(^|\.)(rednote|xiaohongshu|xhslink)\.com$/i.test(url.hostname);
const isInstagram = (url: URL) => /(^|\.)instagra(m\.com|\.am)$/i.test(url.hostname);

/** Whether the site showed the post's address or sent Jom elsewhere, such as a sign-in page. */
function pageKind(url: URL): "post" | "other" {
  return (isInstagram(url) ? INSTAGRAM_POST : REDNOTE_POST).test(url.pathname)
    ? "post"
    : "other";
}

/** The title and caption on a post's page, or null if the page isn't showing the post. */
export function readPostPage(html: string, url: URL): OpenedPost | null {
  // Sign-in and "not available" pages have other addresses, and other words.
  if (pageKind(url) === "other") return null;
  if (isInstagram(url)) return clean("", metaTag(html, "og:description"));
  const id = url.pathname.match(REDNOTE_POST)![1];
  const note = redNoteState(html, id);
  if (note) return clean(note.title, note.desc);
  return clean(metaTag(html, "og:title"), metaTag(html, "og:description"));
}

function clean(title: string, caption: string): OpenedPost | null {
  // A caption of hashtags alone names no places: the post is all in its pictures.
  if (!caption.replace(/#[^#\s]+#?/g, "").trim()) return null;
  return {
    title: title.trim().slice(0, 200),
    caption: caption.trim().slice(0, MAX_CAPTION),
  };
}

/**
 * RedNote puts the post in the page as a script value: JSON, except for bare
 * `undefined` and empty sets and maps such as `new Set([])`.
 */
function redNoteState(
  html: string,
  id: string,
): { title: string; desc: string } | null {
  const raw = html.match(
    /window\.__INITIAL_STATE__\s*=\s*(\{[\s\S]*?\})\s*;?\s*<\/script>/,
  )?.[1];
  if (!raw) return null;
  try {
    const state = JSON.parse(
      raw.replace(
        /"(?:\\.|[^"\\])*"|\bundefined\b|\bnew (?:Set|Map)\([^()"]*\)/g,
        (m) => (m[0] === '"' ? m : "null"),
      ),
    );
    const note = state?.note?.noteDetailMap?.[id]?.note;
    if (typeof note?.desc !== "string") return null;
    return {
      title: typeof note.title === "string" ? note.title : "",
      desc: note.desc,
    };
  } catch {
    return null;
  }
}

function metaTag(html: string, name: string): string {
  for (const [tag] of html.matchAll(/<meta\b(?:"[^"]*"|'[^']*'|[^>"'])*>/gi)) {
    const attr = (key: string) => {
      const m = tag.match(
        new RegExp(`\\s${key}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "i"),
      );
      return m?.[1] ?? m?.[2];
    };
    if ((attr("property") ?? attr("name"))?.toLowerCase() === name)
      return decodeEntities(attr("content") ?? "");
  }
  return "";
}

const NAMED: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};
function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, e: string) => {
    if (e[0] !== "#") return NAMED[e.toLowerCase()] ?? whole;
    const code = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : Number(e.slice(1));
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
  });
}

/** The link in the link box: on its own, or inside the text RedNote's Share button copies. */
export function linkIn(field: string): string | undefined {
  const text = field.trim();
  const url = findUrl(text);
  if (url) return url;
  // "www.rednote.com/..." typed without https://.
  const bare = `https://${text}`;
  return /^\S+$/.test(text) && openableUrl(bare) ? bare : undefined;
}

const BrowserAnswer = z.object({
  success: z.literal(true),
  result: z.string(),
  meta: z.object({ status: z.number(), finalUrl: z.string() }),
});

export type BrowserKeys = { accountId: string; token: string };
/** Cloudflare's free plan starts one page every 10 seconds, so a short wait can be worth it. */
const MAX_WAIT_S = 11;

/**
 * Opens the pasted post in Cloudflare's hosted browser (ADR 0036). RedNote shows
 * a plain page load its sign-in page, but shows a browser the post. Cloudflare
 * marks the request as coming from its browser and Jom leaves that alone: no
 * other user agent, no cookies, no sign-in. Only the page itself is loaded,
 * without scripts or pictures, because the caption is already in it.
 */
export async function openPostInBrowser(
  raw: string,
  keys: BrowserKeys,
  fetcher: typeof fetch = fetch,
  wait: (ms: number) => Promise<unknown> = (ms) =>
    new Promise((r) => setTimeout(r, ms)),
): Promise<OpenResult> {
  if (!openableUrl(raw)) return { ok: false, reason: "site not on the list" };
  const ask = () =>
    fetcher(
      `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(keys.accountId)}/browser-run/content?cacheTTL=0`,
      {
        method: "POST",
        cache: "no-store",
        signal: AbortSignal.timeout(25_000),
        headers: {
          Authorization: `Bearer ${keys.token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          url: raw,
          setJavaScriptEnabled: false,
          allowResourceTypes: ["document"],
          gotoOptions: { waitUntil: "domcontentloaded", timeout: 15_000 },
        }),
      },
    );
  try {
    let res = await ask();
    if (res.status === 429) {
      const seconds = Number(res.headers.get("retry-after") ?? NaN);
      if (seconds >= 0 && seconds <= MAX_WAIT_S) {
        await res.body?.cancel();
        await wait(seconds * 1000);
        res = await ask();
      }
    }
    if (!res.ok) {
      await res.body?.cancel();
      return {
        ok: false,
        reason: `browser status ${res.status}`,
        busy: res.status === 429,
      };
    }
    const body = await readCapped(res);
    if (body === null) return { ok: false, reason: "page too large" };
    const answer = BrowserAnswer.safeParse(JSON.parse(body));
    if (!answer.success) return { ok: false, reason: "browser answer not understood" };
    const { meta, result } = answer.data;
    if (meta.status >= 400) return { ok: false, reason: `status ${meta.status}` };
    const url = openableUrl(meta.finalUrl);
    if (!url) return { ok: false, reason: "redirected off the list" };
    const post = readPostPage(result, url);
    return post
      ? { ok: true, post }
      : { ok: false, reason: `no caption in the browser (${pageKind(url)})` };
  } catch (e) {
    return { ok: false, reason: `browser: ${(e as Error).name}` };
  }
}

/** For local demos (JOM_DEMO_IMPORT=1): any link "opens" as this sample post. */
const demoOpener: PostOpener = async () => ({
  ok: true,
  post: {
    title: "",
    caption: "Senso-ji, Tokyo, JP\nMeiji Jingu, Tokyo, JP\nShibuya Sky\nTsukiji Outer Market",
  },
});

export function getPostOpener(env = process.env): PostOpener {
  if (env.JOM_DEMO_IMPORT === "1") return demoOpener;
  const accountId = env.CLOUDFLARE_ACCOUNT_ID;
  const token = env.CLOUDFLARE_BROWSER_TOKEN;
  if (!accountId || !token) return openPost;
  return (raw) => {
    const url = openableUrl(raw);
    return url && isRedNote(url)
      ? openPostInBrowser(raw, { accountId, token })
      : openPost(raw);
  };
}
