import { Trip } from "@/lib/domain/schemas";
import type { GuideOutput } from "@/lib/guide/writer";

const place = (id: string, name: string, category: string, lat: number, lng: number, localName?: string) => ({ provider: "google", providerPlaceId: id, name, localName, category, location: { lat, lng }, tags: [] });
type Extra = Record<string, unknown>;
const stop = (day: number, order: number, start: string, end: string, kind: string, p: ReturnType<typeof place>, extra: Extra = {}) => ({ id: `${day}-${order}`, day, order, start, end, kind, place: p, origin: "suggested", note: "", ...extra });

const linhUng = place("g-linh", "Linh Ung Pagoda", "sight", 16.1003, 108.2778, "Chùa Linh Ứng");
const beach = place("g-beach", "My Khe Beach", "park", 16.0614, 108.2468);
const bepCuon = place("g-bep", "Bếp Cuốn Đà Nẵng", "food", 16.053, 108.244);
const hotel = place("g-hotel", "Seashore Hotel", "sight", 16.06, 108.245);
const market = place("g-market", "Han Market", "shopping", 16.0682, 108.2244, "Chợ Hàn");
const cathedral = place("g-cath", "Da Nang Cathedral", "sight", 16.0667, 108.2232);
const bridge = place("g-bridge", "Dragon Bridge", "sight", 16.0611, 108.2274, "Cầu Rồng");

/** Two days in Da Nang with a flight, a booked hotel, meals with dishes, and a beach visited twice. */
export const daNang = Trip.parse({
  id: "t1",
  ownerId: "u1",
  createdAt: "2026-12-01T00:00:00Z",
  status: "ready",
  preferences: {
    city: "Da Nang",
    country: "VN",
    startDate: "2027-11-02",
    days: 2,
    allergies: "peanuts",
    tickets: [{ mode: "flight", from: "Kuala Lumpur", to: "Da Nang", departAt: "2027-11-02T10:30", arriveAt: "2027-11-02T12:05" }],
    travellerNotes: "SECRET NOTE",
  },
  plan: {
    title: "2 days in Da Nang",
    days: [
      {
        day: 1,
        date: "2027-11-02",
        theme: "Son Tra peninsula and the beach",
        notes: ["Dress modestly at Linh Ung Pagoda.", "Tell Bếp Cuốn about the peanut allergy."],
        stops: [
          stop(1, 0, "13:00", "13:30", "stay", hotel, { stayAction: "check_in" }),
          stop(1, 1, "15:00", "16:30", "visit", linhUng, { note: "Go for the sea view and the tall Lady Buddha.", travelMin: 20, travelMode: "taxi" }),
          stop(1, 2, "17:00", "18:15", "visit", beach, { note: "Sunset walk on the sand.", travelMin: 15, travelMode: "taxi" }),
          stop(1, 3, "18:30", "19:45", "meal", bepCuon, { note: "Local rolls and pancakes.", travelMin: 8, travelMode: "walk", dishes: ["Bánh xèo", "Gỏi cuốn"] }),
        ],
      },
      {
        day: 2,
        date: "2027-11-03",
        theme: "City centre",
        notes: [],
        stops: [
          stop(2, 0, "07:00", "08:00", "visit", beach, { note: "Morning swim." }),
          stop(2, 1, "09:00", "10:30", "visit", market, { note: "Bargain politely.", travelMin: 12, travelMode: "taxi", hoursChecked: false }),
          stop(2, 2, "10:45", "11:30", "visit", cathedral, { note: "The pink church.", travelMin: 4, travelMode: "walk" }),
          stop(2, 3, "19:30", "21:00", "visit", bridge, { note: "Lights after dark.", travelMin: 10, travelMode: "walk" }),
        ],
      },
    ],
    stays: [],
    warnings: ["November is the rainy season: pack a light raincoat."],
  },
});

const STORIES: Record<string, string> = { p1: "相传当地渔民曾在海边发现一尊佛像，便建庙供奉，祈求风平浪静。" };
const zhPlace = (id: string, name: string, about: string, tip: GuideOutput["places"][number]["tip"] = null, dishes: string[] = [], inside: { name: string; note: string }[] = []) => ({ id, name, about, story: STORIES[id] ?? "", tip, dishes, inside });
export const zhOutput: GuideOutput = {
  title: "越南岘港之旅",
  prep: [
    { topic: "entry", text: "护照有效期须在入境日起还有6个月以上。请准备好机票和酒店地址，可截图存手机。" },
    { topic: "time", text: "越南比马来西亚慢1小时。手册里所有时间都是越南当地时间。" },
    { topic: "power", text: "越南插座多为两孔，请带一个万用转换插头。充电宝一定要放手提行李，不可托运。" },
    { topic: "money", text: "越南用越南盾（VND），面额很大，付钱前先数清楚有几个零。" },
    { topic: "weather", text: "11月是中部雨季，常有阵雨，请带雨衣或折叠伞。" },
  ],
  safety: "越南路上摩托车非常多，过马路请放慢步伐。人多的地方请把包包背在前面。",
  special: null,
  days: [
    { day: 1, theme: "山茶半岛 · 美溪海滩", notes: ["参观灵应寺请穿过肩过膝的衣服。", "请告诉 Bếp Cuốn 同行者对花生过敏。"] },
    { day: 2, theme: "岘港市区", notes: [] },
  ],
  places: [
    zhPlace("p1", "山茶半岛灵应寺", "山茶半岛是岘港的绿色半岛，灵应寺最有名的是俯望大海的海岸观音像，视野辽阔，空气清新。观音面朝东海，象征保佑渔民平安出海、风调雨顺。", { kind: "tip", text: "寺院有石阶，请穿好走的鞋。" }),
    zhPlace("p2", "美溪海滩", "岘港最有名的海滩，白砂细腻，海水平缓清澈。傍晚在沙滩上散步、看海，很轻松舒服。", { kind: "watch_out", text: "11月海浪较大，请不要下水游泳，在沙滩边走走拍照就好。" }),
    zhPlace("p3", "", "当地人也爱的越南菜馆，可以尝试越南春卷和煎饼。", null, ["越南煎饼", "鲜虾春卷"]),
    zhPlace("p4", "韩市场", "岘港市中心的传统市场，卖干货、咖啡、茶叶、布料和各种小吃。", { kind: "watch_out", text: "市场人多拥挤，请看好随身物品。" }),
    zhPlace("p5", "粉红大教堂", "建于法国殖民时期的天主教堂，外墙呈淡粉红色，是热门拍照点。"),
    zhPlace("p6", "龙桥", "岘港地标，桥身是一条金色巨龙，晚上亮灯后最好看。"),
  ],
};
