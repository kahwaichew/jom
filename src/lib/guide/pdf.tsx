import { Circle, Document, Image, Line, Link, Page, Path, Rect, renderToBuffer, StyleSheet, Svg, Text, View } from "@react-pdf/renderer";
import type { ReactNode } from "react";
import { DAY_COLORS } from "@/components/trip/day-colors";
import { fontsFor, pageLang } from "./fonts";
import { type IconName, type IconShape, ICONS } from "./icons";
import { LABELS } from "./labels";
import type { GuideDay, GuideModel, GuidePlace } from "./model";
import type { LoadedPhoto } from "./photos";
import type { GuideTip } from "./types";

const WIDTH = 675;
/** PDF readers refuse pages over 14,400 points (200 inches), so a very long trip continues on another long page. */
export const MAX_HEIGHT = 14_000;

const C = { forest: "#0e3b2e", lime: "#c6f432", ink: "#0e1f17", mute: "#5b6b60", mist: "#f1f6e6", line: "#e3ebd2", card: "#ffffff", tip: "#eef8d3", tipBar: "#7fae1c", warn: "#ffe8e5", warnBar: "#ff6b5b", warnText: "#b3261e" };

const s = StyleSheet.create({
  page: { backgroundColor: C.mist, color: C.ink, fontSize: 11, fontWeight: 500, lineHeight: 1.55, paddingBottom: 28 },
  body: { paddingHorizontal: 32 },
  bold: { fontWeight: 800 },
  coverText: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, alignItems: "center", justifyContent: "center", paddingHorizontal: 48 },
  section: { flexDirection: "row", alignItems: "center", gap: 9, marginTop: 28, marginBottom: 14, borderLeftWidth: 5, borderLeftColor: C.lime, paddingLeft: 11 },
  card: { backgroundColor: C.card, borderRadius: 12, padding: 14, borderTopWidth: 4, borderTopColor: C.forest },
  day: { backgroundColor: C.card, borderRadius: 14, marginBottom: 26 },
  dayHead: { backgroundColor: C.forest, borderTopLeftRadius: 14, borderTopRightRadius: 14, paddingHorizontal: 20, paddingVertical: 15 },
  pill: { backgroundColor: C.lime, color: C.forest, borderRadius: 11, paddingHorizontal: 11, paddingTop: 3, paddingBottom: 3, fontSize: 11, fontWeight: 800, lineHeight: 1.3 },
  table: { backgroundColor: C.mist, borderRadius: 10, paddingHorizontal: 15, paddingVertical: 8 },
  row: { flexDirection: "row", paddingVertical: 5 },
  box: { borderLeftWidth: 4, borderRadius: 8, paddingHorizontal: 15, paddingVertical: 11, marginTop: 10 },
});

export function GuideDocument({ guide, days, first, last, families }: { guide: GuideModel; days: GuideDay[]; first: boolean; last: boolean; families: string[] }) {
  const L = LABELS[guide.lang];
  return (
    <Page size={{ width: WIDTH } as never} style={[s.page, { fontFamily: families as never }]}>
      {first && <Cover guide={guide} />}
      <View style={[s.body, first ? {} : { paddingTop: 28 }]}>
        {first && <Prep guide={guide} />}
        {first && (
          <Section icon="days">{L.days}</Section>
        )}
        {days.map((d) => (
          <Day key={d.day} day={d} guide={guide} />
        ))}
        {last && <Foot guide={guide} />}
      </View>
    </Page>
  );
}

function Icon({ name, size, color }: { name: IconName; size: number; color: string }) {
  return (
    <Svg viewBox="0 0 24 24" style={{ width: size, height: size }}>
      {(ICONS[name] as IconShape[]).map(([tag, a], i) => {
        const pen = { stroke: color, strokeWidth: 2, fill: "none", strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
        if (tag === "path") return <Path key={i} d={a.d} {...pen} />;
        if (tag === "circle") return <Circle key={i} cx={a.cx} cy={a.cy} r={a.r} {...pen} />;
        if (tag === "rect") return <Rect key={i} x={a.x} y={a.y} width={a.width} height={a.height} rx={a.rx} {...pen} />;
        return <Line key={i} x1={a.x1} y1={a.y1} x2={a.x2} y2={a.y2} {...pen} />;
      })}
    </Svg>
  );
}

const src = (p: LoadedPhoto) => ({ data: p.data, format: "jpg" as const });

function Cover({ guide }: { guide: GuideModel }) {
  const height = 320;
  return (
    <View style={{ height, backgroundColor: C.forest }}>
      {guide.cover ? (
        // eslint-disable-next-line jsx-a11y/alt-text -- a PDF image, not an HTML one
        <Image src={src(guide.cover)} style={{ width: WIDTH, height, objectFit: "cover" }} />
      ) : (
        <Skyline seed={guide.title} width={WIDTH} height={height} />
      )}
      <View style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: C.forest, opacity: guide.cover ? 0.55 : 0.2 }} />
      <View style={s.coverText}>
        <Text style={{ color: "#fff", fontSize: guide.title.length > 34 ? 30 : 40, fontWeight: 800, textAlign: "center", lineHeight: 1.25 }}>{guide.title}</Text>
        {guide.highlights ? <Text style={{ color: "#fff", fontSize: 13, marginTop: 12, textAlign: "center" }}>{guide.highlights}</Text> : null}
        <Text style={{ marginTop: 18, backgroundColor: C.lime, color: C.forest, borderRadius: 15, paddingHorizontal: 18, paddingTop: 6, paddingBottom: 6, fontSize: 12.5, fontWeight: 800, lineHeight: 1.3 }}>{guide.dates}</Text>
      </View>
    </View>
  );
}

/** A flat city skyline, for trips with no free photo. */
function Skyline({ seed, width, height }: { seed: string; width: number; height: number }) {
  let h = 0;
  for (const c of seed) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return (
    <Svg viewBox="0 0 200 95" style={{ width, height }}>
      <Rect x="0" y="0" width="200" height="95" fill="#1b6b52" />
      <Circle cx={String(168 + (h % 14))} cy="17" r="8" fill={C.lime} />
      {Array.from({ length: 18 }, (_, i) => {
        const v = (h >> (i % 16)) & 7;
        return <Rect key={i} x={String(2 + i * 11)} y={String(78 - v * 5)} width={String(7 + (v % 3))} height={String(17 + v * 5)} fill={i % 2 ? "#12503e" : C.forest} />;
      })}
    </Svg>
  );
}

function Section({ icon, children }: { icon: IconName; children: ReactNode }) {
  return (
    <View style={s.section}>
      <Icon name={icon} size={18} color={C.forest} />
      <Text style={{ fontSize: 18, fontWeight: 800, color: C.forest, lineHeight: 1.3 }}>{children}</Text>
    </View>
  );
}

function Prep({ guide }: { guide: GuideModel }) {
  const L = LABELS[guide.lang];
  if (!guide.prep.length && !guide.safety && !guide.special && !guide.general.length) return null;
  const pairs = guide.prep.flatMap((c, i) => (i % 2 ? [] : [[c, guide.prep[i + 1]]]));
  return (
    <View>
      <Section icon="prep">{L.prep}</Section>
      <View style={{ gap: 12 }}>
        {pairs.map((pair, i) => (
          <View key={i} style={{ flexDirection: "row", gap: 12 }}>
            {pair.map((c, j) =>
              c ? (
                <View key={c.topic} style={[s.card, { flex: 1, borderTopColor: DAY_COLORS[(i * 2 + j) % DAY_COLORS.length] }]}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 7, marginBottom: 4 }}>
                    <Icon name={c.topic} size={14} color={DAY_COLORS[(i * 2 + j) % DAY_COLORS.length]} />
                    <Text style={{ fontWeight: 800, fontSize: 12.5, color: C.forest }}>{c.title}</Text>
                  </View>
                  <Text>{c.text}</Text>
                  {c.foot ? <Text style={{ color: C.mute, fontSize: 9.5, marginTop: 4 }}>{c.foot}</Text> : null}
                </View>
              ) : null,
            )}
          </View>
        ))}
      </View>
      {guide.general.length > 0 && <Box kind="tip" title={L.goodToKnow} lines={guide.general} />}
      {guide.safety ? <Box kind="watch_out" title={L.safety} lines={[guide.safety]} /> : null}
      {guide.special && (
        <View>
          <Section icon="special">{guide.special.title}</Section>
          <View style={s.card}>
            <Text style={{ marginBottom: 6 }}>{guide.special.intro}</Text>
            <Bullets lines={guide.special.points} color={C.warnBar} />
          </View>
        </View>
      )}
    </View>
  );
}

function Bullets({ lines, color }: { lines: string[]; color: string }) {
  return (
    <View style={{ gap: 3 }}>
      {lines.map((l, i) => (
        <View key={i} style={{ flexDirection: "row" }}>
          <View style={{ width: 5, height: 5, borderRadius: 2.5, backgroundColor: color, marginTop: 6.5, marginRight: 9 }} />
          <Text style={{ flex: 1 }}>{l}</Text>
        </View>
      ))}
    </View>
  );
}

function Box({ kind, title, lines }: { kind: GuideTip["kind"]; title: string; lines: string[] }) {
  const warn = kind === "watch_out";
  return (
    <View style={[s.box, { backgroundColor: warn ? C.warn : C.tip, borderLeftColor: warn ? C.warnBar : C.tipBar }]}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 2 }}>
        <Icon name={kind} size={12} color={warn ? C.warnText : C.forest} />
        <Text style={{ fontWeight: 800, color: warn ? C.warnText : C.forest }}>{title}</Text>
      </View>
      {lines.length === 1 ? <Text>{lines[0]}</Text> : <Bullets lines={lines} color={warn ? C.warnBar : C.tipBar} />}
    </View>
  );
}

function Day({ day, guide }: { day: GuideDay; guide: GuideModel }) {
  const L = LABELS[guide.lang];
  const color = DAY_COLORS[(day.day - 1) % DAY_COLORS.length];
  return (
    <View style={s.day}>
      <View style={[s.dayHead, { borderBottomWidth: 4, borderBottomColor: color }]}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <Text style={s.pill}>{day.label}</Text>
          <Text style={{ color: "#fff", fontSize: 17, fontWeight: 800, lineHeight: 1.3 }}>{day.date}</Text>
        </View>
        {day.theme ? <Text style={{ color: "#fff", marginTop: 5 }}>{day.theme}</Text> : null}
      </View>
      <View style={{ paddingHorizontal: 20, paddingTop: 18, paddingBottom: 20 }}>
        <View style={s.table}>
          {day.rows.length === 0 && <Text style={{ paddingVertical: 5 }}>{L.freeDay}</Text>}
          {day.rows.map((r, i) => (
            <View key={i} style={[s.row, i ? { borderTopWidth: 1, borderTopColor: C.line } : {}]}>
              <Text style={{ width: 52, fontWeight: 800, color: C.forest }}>{r.time}</Text>
              <Text style={[{ flex: 1, paddingRight: 10 }, r.kind === "ticket" ? s.bold : {}]}>{r.text}</Text>
              {r.hint ? <Text style={{ color: C.mute, fontSize: 9.5, maxWidth: 210, textAlign: "right", paddingTop: 1.5 }}>{r.hint}</Text> : null}
            </View>
          ))}
        </View>
        {day.places.map((p) => (
          <PlaceBlock key={p.id} place={p} color={color} guide={guide} />
        ))}
        {day.notes.length > 0 && (
          <View style={{ marginTop: 10 }}>
            <Box kind="watch_out" title={L.dayNotes} lines={day.notes} />
          </View>
        )}
      </View>
    </View>
  );
}

function PlaceBlock({ place, color, guide }: { place: GuidePlace; color: string; guide: GuideModel }) {
  const L = LABELS[guide.lang];
  return (
    <View style={{ marginTop: 20 }}>
      <Link src={place.mapUrl} style={{ textDecoration: "none", color: C.forest }}>
        <View style={{ flexDirection: "row", alignItems: "center", borderLeftWidth: 3.5, borderLeftColor: color, paddingLeft: 9 }}>
          <Text style={{ flex: 1, fontSize: 13.5, fontWeight: 800, color: C.forest, lineHeight: 1.35 }}>{place.name}</Text>
          <Icon name="pin" size={13} color={color} />
        </View>
      </Link>
      {place.about ? <Text style={{ marginTop: 6 }}>{place.about}</Text> : null}
      {place.story ? (
        <Text style={{ marginTop: 5 }}>
          <Text style={s.bold}>{L.labelled(L.story, "")}</Text>
          {place.story}
        </Text>
      ) : null}
      {place.dishes.length > 0 && (
        <Text style={{ marginTop: 3 }}>
          <Text style={s.bold}>{L.labelled(L.mustTry, "")}</Text>
          {place.dishes.join(guide.lang === "zh-Hans" ? "、" : ", ")}
        </Text>
      )}
      {place.inside.map((x, i) => (
        <View key={i} wrap={false} style={{ flexDirection: "row", marginTop: i === 0 ? 8 : 4 }}>
          <Text style={{ width: 40, color, fontWeight: 800 }}>{x.time}</Text>
          <Text style={{ flex: 1 }}>
            <Text style={s.bold}>{x.eat ? L.labelled(L.eat, x.name) : x.name}</Text>
            {x.note ? `  ${x.note}` : ""}
          </Text>
        </View>
      ))}
      <Photos photos={place.photos} />
      {place.tip && <Box kind={place.tip.kind} title={place.tip.kind === "tip" ? L.tip : L.watchOut} lines={[place.tip.text]} />}
    </View>
  );
}

const INNER = WIDTH - 2 * 32 - 2 * 20;
const GAP = 8;

/** One to three photos in a row, all the same height. Tall ones get narrower frames, so little is cropped. */
function Photos({ photos }: { photos: LoadedPhoto[] }) {
  if (photos.length === 0) return null;
  const ratios = photos.map((p) => Math.min(1.6, Math.max(0.75, p.width / p.height)));
  const total = ratios.reduce((a, b) => a + b, 0);
  const height = Math.min(230, (INNER - GAP * (photos.length - 1)) / total);
  return (
    <View style={{ flexDirection: "row", gap: GAP, marginTop: 9 }}>
      {photos.map((p, i) => (
        <View key={p.url} style={{ width: ratios[i] * height }}>
          {/* eslint-disable-next-line jsx-a11y/alt-text -- a PDF image, not an HTML one */}
          <Image src={src(p)} style={{ width: ratios[i] * height, height, objectFit: "cover", borderRadius: 9 }} />
          {p.caption ? <Text style={{ fontSize: 9.5, color: C.mute, textAlign: "center", marginTop: 2 }}>{p.caption}</Text> : null}
        </View>
      ))}
    </View>
  );
}

function Foot({ guide }: { guide: GuideModel }) {
  const L = LABELS[guide.lang];
  const small = { fontSize: 8.5, color: C.mute };
  return (
    <View style={{ gap: 3 }}>
      <Text style={[small, { fontSize: 9.5 }]}>{L.checkBeforeYouGo}</Text>
      {guide.hasDishPhotos && <Text style={small}>{L.dishPhotos}</Text>}
      {guide.credits.length > 0 && (
        <Text style={small}>
          {L.photoCredits} (Wikimedia Commons):{" "}
          {guide.credits.map((c, i) => (
            <Link key={c.page} src={c.page} style={{ color: C.mute, textDecoration: "none" }}>
              {i ? "; " : ""}
              {c.title}, {c.author}, {c.license}
            </Link>
          ))}
        </Text>
      )}
      <Text style={{ textAlign: "center", marginTop: 14, fontWeight: 800, color: C.forest }}>{L.madeWith}</Text>
    </View>
  );
}

/** Rewrites every string in the guide; photo bytes are left alone. */
function mapStrings<T>(value: T, f: (s: string) => string): T {
  if (typeof value === "string") return f(value) as T;
  if (Buffer.isBuffer(value)) return value;
  if (Array.isArray(value)) return value.map((v) => mapStrings(v, f)) as T;
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, /url$/i.test(k) || k === "page" ? v : mapStrings(v, f)])) as T;
  return value;
}

function allText(guide: GuideModel): string {
  const parts: string[] = [];
  mapStrings(guide, (t) => (parts.push(t), t));
  const L = LABELS[guide.lang];
  mapStrings(L as unknown as Record<string, unknown>, (t) => (parts.push(t), t));
  return parts.join("");
}

const heights = (pdf: Buffer) => [...pdf.toString("latin1").matchAll(/\/MediaBox \[0 0 [\d.]+ ([\d.]+)\]/g)].map((m) => Number(m[1]));

/** Draws the guide as one long page; trips too long for one page continue on as few more as needed, split between days. */
export async function renderGuide(raw: GuideModel): Promise<Buffer> {
  const { families, missing } = fontsFor(allText(raw), raw.lang);
  // Characters no font has (emoji, some scripts) would print as wrong glyphs, so they are left out.
  const guide = missing.size ? mapStrings(raw, (t) => [...t].filter((c) => !missing.has(c)).join("").replace(/ ?\(\s*\)|（\s*）/g, "")) : raw;
  for (let pages = 1; ; pages++) {
    const size = Math.ceil(guide.days.length / pages);
    const parts = Array.from({ length: Math.ceil(guide.days.length / size) }, (_, i) => guide.days.slice(i * size, i * size + size));
    const pdf = await renderToBuffer(
      <Document title={guide.title} author="Jom" language={pageLang(guide.lang)}>
        {parts.map((days, i) => (
          <GuideDocument key={i} guide={guide} days={days} first={i === 0} last={i === parts.length - 1} families={families} />
        ))}
      </Document>,
    );
    if (size === 1 || heights(pdf).every((h) => h <= MAX_HEIGHT)) return pdf;
  }
}
