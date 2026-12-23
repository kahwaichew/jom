import { readFileSync } from "node:fs";
import path from "node:path";
import { Font } from "@react-pdf/renderer";
import * as fontkit from "fontkit";
import type { GuideLang } from "./types";

/**
 * Fonts for the PDF: whole font files, because the web's small per-script
 * subsets split a word like "Bếp" into pieces that lines could break between.
 * Only the characters used are embedded, so a guide stays small. next.config.ts
 * lists these files for deployment; the ignore comment stops the bundler from
 * shipping every weight in the packages.
 */
const DIR = path.join(/* turbopackIgnore: true */ process.cwd(), "node_modules", "@expo-google-fonts");
const JAKARTA = { family: "Plus Jakarta Sans", regular: "plus-jakarta-sans/500Medium/PlusJakartaSans_500Medium.ttf", bold: "plus-jakarta-sans/800ExtraBold/PlusJakartaSans_800ExtraBold.ttf" };
/** Also has Latin with every Vietnamese accent, Cyrillic, and Japanese. */
const NOTO_SC = { family: "Noto Sans SC", regular: "noto-sans-sc/500Medium/NotoSansSC_500Medium.ttf", bold: "noto-sans-sc/700Bold/NotoSansSC_700Bold.ttf" };
const NOTO_KR = { family: "Noto Sans KR", regular: "noto-sans-kr/500Medium/NotoSansKR_500Medium.ttf", bold: "noto-sans-kr/700Bold/NotoSansKR_700Bold.ttf" };

type Face = typeof JAKARTA;
const FACES: Record<GuideLang, Face[]> = {
  en: [JAKARTA, NOTO_SC, NOTO_KR],
  // One font for Chinese, its punctuation and the Latin names between them, so lines break in the right places.
  "zh-Hans": [NOTO_SC, NOTO_KR],
};

const file = (f: string) => path.join(DIR, f);
for (const f of [JAKARTA, NOTO_SC, NOTO_KR]) {
  Font.register({ family: f.family, fonts: [{ src: file(f.regular), fontWeight: 500 }, { src: file(f.bold), fontWeight: 800 }] });
}

const opened = new Map<string, fontkit.Font>();
function glyphs(f: Face) {
  if (!opened.has(f.family)) opened.set(f.family, fontkit.create(readFileSync(file(f.regular))) as fontkit.Font);
  return opened.get(f.family)!;
}

/** The font families to print `text` with, and the characters none of them has (emoji, Thai, Arabic). */
export function fontsFor(text: string, lang: GuideLang): { families: string[]; missing: Set<string> } {
  const families = new Set([FACES[lang][0].family]);
  const missing = new Set<string>();
  for (const ch of new Set(text)) {
    const c = ch.codePointAt(0)!;
    if (c < 0x20) continue;
    const face = FACES[lang].find((f) => glyphs(f).hasGlyphForCodePoint(c));
    if (face) families.add(face.family);
    else missing.add(ch);
  }
  return { families: [...families], missing };
}

const isCjk = (c: number) => (c >= 0x2e80 && c <= 0x9fff) || (c >= 0xac00 && c <= 0xd7af) || (c >= 0xf900 && c <= 0xfaff) || (c >= 0xff00 && c <= 0xffef) || c >= 0x20000;
/** Punctuation that must not start a line, or end one, in Chinese and Japanese. */
const NO_START = /[，。、；：？！）》」』】〉”’·…—%,.;:?!)\]]/;
const NO_END = /[（《「『【〈“‘(\[]/;

/** Lets Chinese and Japanese break between any two characters, and never hyphenates other words. */
export function breakWord(word: string | null): string[] {
  if (!word) return [""];
  if (![...word].some((ch) => isCjk(ch.codePointAt(0)!))) return [word];
  const parts: string[] = [];
  let cur = "";
  for (const ch of word) {
    const last = [...cur].at(-1);
    const joins = !last || NO_START.test(ch) || NO_END.test(last) || (!isCjk(ch.codePointAt(0)!) && !isCjk(last.codePointAt(0)!));
    if (joins) cur += ch;
    else {
      // The empty part stops the renderer from printing a hyphen at the break.
      parts.push(cur, "");
      cur = ch;
    }
  }
  return [...parts, cur];
}
Font.registerHyphenationCallback(breakWord);

export const pageLang = (lang: GuideLang) => (lang === "zh-Hans" ? "zh-CN" : "en");
