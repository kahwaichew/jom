import type { GuideLang, PrepTopic } from "./types";

const EN_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const EN_DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const at = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return { y, m, d, weekday: new Date(`${iso}T00:00:00Z`).getUTCDay() };
};

/** The guide's fixed words. Everything else is the plan's or Claude's. */
export interface Labels {
  prep: string;
  days: string;
  topics: Record<PrepTopic, string>;
  safety: string;
  tip: string;
  watchOut: string;
  dayNotes: string;
  goodToKnow: string;
  day: (n: number) => string;
  date: (iso: string) => string;
  range: (from: string, to: string) => string;
  lunch: string;
  dinner: string;
  eat: string;
  checkIn: string;
  checkOut: string;
  freeDay: string;
  travel: Record<"walk" | "transit" | "taxi" | "drive", (min: number) => string>;
  ticket: Record<"train" | "flight" | "bus" | "ferry", string>;
  arrives: (time: string) => string;
  checkHours: string;
  mustTry: string;
  story: string;
  entryCheck: string;
  /** Puts the original name after the translated one. */
  withOriginal: (name: string, original: string) => string;
  /** "Dinner: Bep Cuon". */
  labelled: (label: string, text: string) => string;
  photoCredits: string;
  dishPhotos: string;
  checkBeforeYouGo: string;
  madeWith: string;
}

export const LABELS: Record<GuideLang, Labels> = {
  en: {
    prep: "Before you go",
    days: "Day by day",
    topics: {
      entry: "Passport and entry",
      time: "Local time",
      power: "Plugs and power banks",
      money: "Money and payment",
      network: "Internet and apps",
      weather: "Weather and clothes",
      health: "Medicine and food",
      transport: "Getting around",
    },
    safety: "Stay safe",
    tip: "Tip",
    watchOut: "Watch out",
    dayNotes: "Keep in mind today",
    goodToKnow: "Good to know",
    day: (n) => `Day ${n}`,
    date: (iso) => `${EN_DAYS[at(iso).weekday]}, ${at(iso).d} ${EN_MONTHS[at(iso).m - 1]}`,
    range: (a, b) => {
      const [x, y] = [at(a), at(b)];
      if (a === b) return `${x.d} ${EN_MONTHS[x.m - 1]} ${x.y}`;
      return `${x.d} ${EN_MONTHS[x.m - 1]}${x.y === y.y ? "" : ` ${x.y}`} to ${y.d} ${EN_MONTHS[y.m - 1]} ${y.y}`;
    },
    lunch: "Lunch",
    dinner: "Dinner",
    eat: "Eat",
    checkIn: "Check in",
    checkOut: "Check out",
    freeDay: "A free day",
    travel: { walk: (m) => `${m} min walk`, transit: (m) => `${m} min by metro or bus`, taxi: (m) => `${m} min by taxi`, drive: (m) => `${m} min drive` },
    ticket: { train: "Train", flight: "Flight", bus: "Bus", ferry: "Ferry" },
    arrives: (t) => `arrives ${t}`,
    checkHours: "check hours",
    mustTry: "Try",
    story: "The story",
    entryCheck: "Rules change: check the official immigration website before you book.",
    withOriginal: (n, o) => `${n} (${o})`,
    labelled: (l, t) => `${l}: ${t}`,
    photoCredits: "Photo credits",
    dishPhotos: "Dish photos show the dish in general, not this restaurant's.",
    checkBeforeYouGo: "Opening hours, prices and rules can change. Check them again before you go.",
    madeWith: "Made with Jom",
  },
  "zh-Hans": {
    prep: "出发前准备",
    days: "每日行程",
    topics: {
      entry: "证件与入境",
      time: "时差",
      power: "插头与充电宝",
      money: "钱与支付",
      network: "网络与常用App",
      weather: "天气与衣物",
      health: "药物与饮食",
      transport: "当地交通",
    },
    safety: "安全提醒",
    tip: "小提示",
    watchOut: "注意",
    dayNotes: "今天要特别留意",
    goodToKnow: "温馨提示",
    day: (n) => `Day ${n}`,
    date: (iso) => `${at(iso).m}月${at(iso).d}日（星期${"日一二三四五六"[at(iso).weekday]}）`,
    range: (a, b) => {
      const [x, y] = [at(a), at(b)];
      if (a === b) return `${x.y}年${x.m}月${x.d}日`;
      return `${x.y}年${x.m}月${x.d}日 — ${x.y === y.y ? "" : `${y.y}年`}${y.m}月${y.d}日`;
    },
    lunch: "午餐",
    dinner: "晚餐",
    eat: "用餐",
    checkIn: "入住",
    checkOut: "退房",
    freeDay: "自由活动",
    travel: { walk: (m) => `步行${m}分钟`, transit: (m) => `地铁或巴士${m}分钟`, taxi: (m) => `打车${m}分钟`, drive: (m) => `开车${m}分钟` },
    ticket: { train: "火车", flight: "航班", bus: "巴士", ferry: "渡轮" },
    arrives: (t) => `${t} 抵达`,
    checkHours: "请先确认营业时间",
    mustTry: "推荐菜",
    story: "背景故事",
    entryCheck: "规定可能更改，订票前请到官方移民局网站确认。",
    withOriginal: (n, o) => `${n}（${o}）`,
    labelled: (l, t) => `${l}：${t}`,
    photoCredits: "图片来源",
    dishPhotos: "菜品图片仅供参考，并非该餐厅实拍。",
    checkBeforeYouGo: "营业时间、价格和规定可能更改，出发前请再确认。",
    madeWith: "由 Jom 制作",
  },
};
