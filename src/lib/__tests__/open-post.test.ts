import { describe, expect, it } from "vitest";
import { linkIn, openableUrl, openPost, readPostPage } from "@/lib/saved/open-post";

const ID = "0123456789abcdef01234567";
const POST = `https://www.rednote.com/discovery/item/${ID}?xsec_token=abc`;
const caption = '1 Senso-ji "early"\n2 Tokyo Tower: undefined hours';
const page = (id = ID, desc = caption) =>
  `<html><script>window.__INITIAL_STATE__={"user":undefined,"note":{"noteDetailMap":{"${id}":{"note":{"title":"One day","desc":${JSON.stringify(desc)},"x":undefined}}}}}</script></html>`;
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
      post: { title: "One day", caption },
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
