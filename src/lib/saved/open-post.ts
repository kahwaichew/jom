import { findUrl } from "./types";

/** A post's own words, read from its public page. Used for one reading, never stored. */
export type OpenedPost = { title: string; caption: string };

export type OpenResult =
  | { ok: true; post: OpenedPost }
  /** `reason` is for the log: it never holds the link or its share token. */
  | { ok: false; reason: string };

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

/** RedNote puts the post in the page as a script value: JSON, except for bare `undefined`. */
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
      raw.replace(/"(?:\\.|[^"\\])*"|\bundefined\b/g, (m) =>
        m === "undefined" ? "null" : m,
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

/** For local demos (JOM_DEMO_IMPORT=1): any link "opens" as this sample post. */
const demoOpener: PostOpener = async () => ({
  ok: true,
  post: {
    title: "",
    caption: "Senso-ji, Tokyo, JP\nMeiji Jingu, Tokyo, JP\nShibuya Sky\nTsukiji Outer Market",
  },
});

export function getPostOpener(env = process.env): PostOpener {
  return env.JOM_DEMO_IMPORT === "1" ? demoOpener : openPost;
}
