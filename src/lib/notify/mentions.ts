/**
 * Who an @mention in a chat message points at. Names can have spaces ("@Mei Lin"),
 * so each member's whole name is matched, case-insensitively, and must end at a
 * word boundary. Longer names win, so "@Mei Lin" doesn't also notify "Mei".
 */
export function mentionedIds(text: string, members: { userId: string; name: string }[]): string[] {
  const lower = text.toLowerCase();
  const found = new Set<string>();
  const taken: [number, number][] = [];
  for (const m of [...members].sort((a, b) => b.name.length - a.name.length)) {
    const needle = `@${m.name.toLowerCase()}`;
    for (let i = lower.indexOf(needle); i >= 0; i = lower.indexOf(needle, i + 1)) {
      const end = i + needle.length;
      const next = lower[end];
      if (next && /[\p{L}\p{N}_]/u.test(next)) continue;
      if (taken.some(([a, b]) => i >= a && i < b)) continue;
      taken.push([i, end]);
      found.add(m.userId);
    }
  }
  return [...found];
}

/** The @word being typed at the end of the text, for suggesting names. */
export function mentionQuery(text: string): string | null {
  const m = /(?:^|\s)@([^@\n]{0,40})$/.exec(text);
  return m ? m[1] : null;
}
