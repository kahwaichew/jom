/**
 * Moving a trip invite into the home-screen app.
 *
 * An invite link tapped in another app opens wherever the phone sends web
 * links. On iPhone and iPad that is always Safari: home-screen web apps never
 * receive links and keep their own sign-in, separate from Safari's. On Android
 * an installed Jom (a WebAPK, from Chrome's Install) opens links itself, except
 * from in-app browsers. So the browser page offers "Copy invite", and the app
 * has "Paste invite" (ADR 0016 addendum 2).
 */

/** The invite token in a pasted link or message, or null. Any host, since links may be shortened or forwarded. */
export function inviteTokenFrom(text: string): string | null {
  const m = /\/join\/([A-Za-z0-9_-]{6,128})(?=$|[/?#\s"'<>)])/.exec(text.trim());
  return m ? m[1] : null;
}
