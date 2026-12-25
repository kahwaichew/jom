import { describe, expect, it } from "vitest";
import {
  getPostOpener,
  linkIn,
  loadPictures,
  openableUrl,
  openPost,
  openPostInBrowser,
  readPostPage,
} from "@/lib/saved/open-post";

const ID = "0123456789abcdef01234567";
const POST = `https://www.rednote.com/discovery/item/${ID}?xsec_token=abc`;
const caption = '1 Senso-ji "early"\n2 Tokyo Tower: undefined hours';
const page = (id = ID, desc = caption, extra = "") =>
  `<html><script>window.__INITIAL_STATE__={"user":undefined,"ids":new Set([]),"note":{"noteDetailMap":{"${id}":{"note":{"title":"One day","desc":${JSON.stringify(desc)},"x":undefined${extra}}}}}}</script></html>`;
const html = (body: string) =>
  new Response(body, { headers: { "content-type": "text/html; charset=utf-8" } });
const redirect = (location: string) =>
  new Response(null, { status: 302, headers: { location } });

/** Answers each request in turn and records the addresses asked for. */
function site(...answers: Response[]) {
  const asked: string[] = [];
  const headers: Headers[] = [];
  const fetcher = (async (url: URL, init: RequestInit) => {
    asked.push(String(url));
    headers.push(new Headers(init.headers));
    return answers.shift()!;
  }) as unknown as typeof fetch;
  return { asked, headers, fetcher };
}

describe("which links Jom opens", () => {
  it("opens RedNote and Instagram only", () => {
    for (const ok of [POST, "http://xhslink.com/a/x", "https://www.instagram.com/p/C1/"])
      expect(openableUrl(ok), ok).not.toBeNull();
    for (const no of [
      "http://169.254.169.254/latest/meta-data",
      "http://localhost:3000/",
      "https://rednote.com.evil.test/",
      "https://evilrednote.com/",
      "https://rednote.com@evil.test/",
      "https://user:pw@rednote.com/",
      "https://rednote.com:8443/",
      "file:///etc/passwd",
      "https://blog.example/post",
      "nonsense",
    ])
      expect(openableUrl(no), no).toBeNull();
  });

  it("finds the link inside what the Share button copies", () => {
    expect(linkIn(`58 [东京一日游 - rednote] zfz0 ${POST}`)).toBe(POST);
    expect(linkIn("www.rednote.com/explore/1")).toBe("https://www.rednote.com/explore/1");
    expect(linkIn("Gwangjang Market")).toBeUndefined();
    expect(linkIn("")).toBeUndefined();
  });
});

describe("opening a post", () => {
  it("follows a short link and reads the caption, saying it is Jom", async () => {
    const s = site(redirect(POST), html(page()));
    expect(await openPost("http://xhslink.com/a/x", s.fetcher)).toEqual({
      ok: true,
      post: { title: "One day", caption, pictures: [], video: false },
    });
    expect(s.asked).toEqual(["http://xhslink.com/a/x", POST]);
    expect(s.headers[0].get("user-agent")).toContain("Jom");
  });

  it("never follows a redirect off the list", async () => {
    const s = site(redirect("http://169.254.169.254/"));
    expect((await openPost(POST, s.fetcher)).ok).toBe(false);
    expect(s.asked).toHaveLength(1);
  });

  it("stops at endless redirects, refusals, files and huge pages", async () => {
    const loop = site(...Array.from({ length: 9 }, () => redirect(POST)));
    expect((await openPost(POST, loop.fetcher)).ok).toBe(false);
    expect(loop.asked).toHaveLength(6);
    for (const answer of [
      new Response("no", { status: 403 }),
      new Response("{}", { headers: { "content-type": "application/json" } }),
      html("x".repeat(4 * 1024 * 1024 + 1)),
    ]) {
      const s = site(answer);
      expect((await openPost(POST, s.fetcher)).ok).toBe(false);
      expect(s.asked).toHaveLength(1);
    }
  });

  it("does not take a sign-in page, another post or bare hashtags for the caption", async () => {
    const url = new URL(POST);
    const tagline = '<meta property="og:description" content="Share your life">';
    expect(readPostPage(tagline, new URL("https://www.rednote.com/login"))).toBeNull();
    expect(readPostPage(page("f".repeat(24)), url)).toBeNull();
    expect(readPostPage(page(ID, "#东京[话题]# #travel"), url)).toBeNull();
    expect(readPostPage("<html></html>", url)).toBeNull();
  });

  it("reads the caption from page details when that is all there is", () => {
    const meta = `<meta content="Best &quot;ramen&quot; &#x1F35C; at Ichiran, 5 > 4" property="og:description" />`;
    expect(readPostPage(meta, new URL("https://www.instagram.com/p/C1/"))?.caption).toBe(
      'Best "ramen" 🍜 at Ichiran, 5 > 4',
    );
  });
});

describe("opening a RedNote post in the browser", () => {
  const keys = { accountId: "acc", token: "secret" };
  const answer = (result: string, finalUrl = POST, status = 200) =>
    Response.json({ success: true, result, meta: { status, finalUrl } });
  function cloudflare(...answers: Response[]) {
    const bodies: Record<string, unknown>[] = [];
    const urls: string[] = [];
    const fetcher = (async (url: string, init: RequestInit) => {
      urls.push(url);
      bodies.push(JSON.parse(String(init.body)));
      return answers.shift()!;
    }) as unknown as typeof fetch;
    return { bodies, urls, fetcher };
  }

  it("reads the caption, without dressing up the browser", async () => {
    const cf = cloudflare(answer(page()));
    expect(await openPostInBrowser("http://xhslink.com/a/x", keys, cf.fetcher)).toEqual({
      ok: true,
      post: { title: "One day", caption, pictures: [], video: false },
    });
    expect(cf.urls[0]).toContain("/accounts/acc/browser-run/content");
    expect(cf.bodies[0].url).toBe("http://xhslink.com/a/x");
    for (const k of ["userAgent", "cookies", "setExtraHTTPHeaders", "authenticate"])
      expect(cf.bodies[0]).not.toHaveProperty(k);
  });

  it("never sends other sites to the browser", async () => {
    const cf = cloudflare();
    expect((await openPostInBrowser("http://localhost/", keys, cf.fetcher)).ok).toBe(false);
    expect(cf.urls).toHaveLength(0);
  });

  it("does not try again when RedNote says no", async () => {
    for (const no of [
      answer("<html>Sign in</html>", "https://www.rednote.com/login"),
      answer(page(), "https://elsewhere.test/"),
      answer("no", POST, 403),
      new Response("{}", { status: 422 }),
      new Response("not json"),
    ]) {
      const cf = cloudflare(no);
      const res = await openPostInBrowser(POST, keys, cf.fetcher);
      expect(res.ok).toBe(false);
      expect(cf.urls).toHaveLength(1);
    }
  });

  it("waits out Cloudflare's short limit once, and says when the day's allowance is gone", async () => {
    const limited = (after: string) =>
      new Response("{}", { status: 429, headers: { "retry-after": after } });
    const waits: number[] = [];
    const wait = async (ms: number) => waits.push(ms);
    const short = cloudflare(limited("8"), answer(page()));
    expect((await openPostInBrowser(POST, keys, short.fetcher, wait)).ok).toBe(true);
    expect(waits).toEqual([8000]);
    const day = cloudflare(limited("40000"));
    expect(await openPostInBrowser(POST, keys, day.fetcher, wait)).toMatchObject({ ok: false, busy: true });
    expect(waits).toHaveLength(1);
  });

  it("is used only once both keys are set", () => {
    const env = (e: Record<string, string>) => e as unknown as NodeJS.ProcessEnv;
    expect(getPostOpener(env({}))).toBe(openPost);
    expect(getPostOpener(env({ CLOUDFLARE_ACCOUNT_ID: "a" }))).toBe(openPost);
    expect(
      getPostOpener(env({ CLOUDFLARE_ACCOUNT_ID: "a", CLOUDFLARE_BROWSER_TOKEN: "t" })),
    ).not.toBe(openPost);
  });
});

describe("the post's pictures", () => {
  const url = new URL(POST);
  const img = "http://sns-web-i10.rednotecdn.com/a/b!webp_3";
  const list = (type: string) =>
    `,"type":"${type}","imageList":[{"urlDefault":"${img}"},{"urlDefault":"http://169.254.169.254/x"},{"urlDefault":""}]`;
  const picture = (type = "image/webp", body = "pic") =>
    new Response(body, { headers: { "content-type": type } });

  it("finds them on the page, from RedNote's picture servers only", () => {
    expect(readPostPage(page(ID, caption, list("normal")), url)?.pictures).toEqual([img]);
    // Hashtags alone: the pictures are all there is to read.
    expect(readPostPage(page(ID, "#travel", list("normal")), url)).toMatchObject({ caption: "", pictures: [img] });
    expect(readPostPage(page(ID, "#travel", list("video")), url)).toMatchObject({ caption: "", pictures: [], video: true });
  });

  it("finds them in an Instagram post, clips among them included", () => {
    const pic = (n: string) => ({ candidates: [{ url: `https://scontent-x.cdninstagram.com/${n}` }, { url: "https://scontent-x.cdninstagram.com/crop?stp=c0.9.9a_dst-jpg_p1080x1080_tt6" }, ...(n === "2" ? [{ url: "https://scontent-x.cdninstagram.com/2?stp=dst-jpg_e35_p1080x1080_tt6" }] : [])] });
    const ig = (post: object) =>
      `<script type="application/json" data-x>{"a":[{"code":"Other","media_type":1,"image_versions2":{}},{"b":${JSON.stringify({ code: "C-1_a", caption: { text: "Kyoto" }, ...post })}}]}</script>`;
    const at = new URL("https://www.instagram.com/someone/p/C-1_a/");
    const carousel = ig({
      media_type: 8,
      image_versions2: pic("cover"),
      carousel_media: [
        { media_type: 1, image_versions2: pic("1") },
        { media_type: 2, image_versions2: pic("2") },
      ],
    });
    expect(readPostPage(carousel, at)).toEqual({
      title: "",
      caption: "Kyoto",
      pictures: [
        "https://scontent-x.cdninstagram.com/1",
        "https://scontent-x.cdninstagram.com/2?stp=dst-jpg_e35_p1080x1080_tt6",
      ],
      video: true,
    });
    expect(readPostPage(ig({ media_type: 1, image_versions2: pic("1") }), at)).toMatchObject({ video: false, pictures: [expect.any(String)] });
    expect(readPostPage(ig({ media_type: 2, image_versions2: pic("1") }), at)).toMatchObject({ video: true, pictures: [] });
  });

  it("loads them over https", async () => {
    const s = site(picture());
    expect(await loadPictures([img], s.fetcher)).toEqual([
      { mediaType: "image/webp", base64: Buffer.from("pic").toString("base64") },
    ]);
    expect(s.asked[0]).toBe(img.replace("http:", "https:"));
  });

  it("gives none if one is missing, not a picture, too large or elsewhere", async () => {
    for (const bad of [
      new Response("no", { status: 403 }),
      picture("text/html"),
      picture("image/webp", "x".repeat(3 * 1024 * 1024 + 1)),
    ])
      expect(await loadPictures([img, img], site(picture(), bad).fetcher)).toEqual([]);
    const s = site(picture());
    expect(await loadPictures(["https://rednotecdn.com.evil.test/x"], s.fetcher)).toEqual([]);
    expect(s.asked).toEqual([]);
  });
});
