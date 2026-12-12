import { rows } from "./types";

/** Sample curated starter list for Seoul. WGS-84, approximate. Hand-check before launch. */
export const seoul = {
  city: "Seoul",
  aliases: ["seoul", "서울", "首尔"],
  country: "KR",
  currency: "KRW",
  center: { lat: 37.5665, lng: 126.978 },
  areas: [
    { name: "Myeongdong", lat: 37.5636, lng: 126.9850 },
    { name: "Insadong", lat: 37.5740, lng: 126.9850 },
    { name: "Hongdae", lat: 37.5563, lng: 126.9220 },
    { name: "Dongdaemun", lat: 37.5665, lng: 127.0092 },
  ],
  places: rows("sel", [
    ["001", "Gyeongbokgung Palace", "경복궁", "sight", 37.5796, 126.9770, "Jongno", 4.6, 1, 120, "09:00", "18:00", ["palace", "photo", "history"], "Gyeongbokgung ticket"],
    ["002", "Bukchon Hanok Village", "북촌한옥마을", "sight", 37.5826, 126.9830, "Jongno", 4.4, 0, 60, "10:00", "17:00", ["photo", "free"]],
    ["003", "Insadong", "인사동", "shopping", 37.5740, 126.9850, "Insadong", 4.3, 2, 60, "10:00", "21:00", ["crafts", "tea"]],
    ["004", "Gwangjang Market", "광장시장", "food", 37.5700, 126.9996, "Jongno", 4.4, 1, 60, "09:00", "23:00", ["street-food", "local"]],
    ["005", "Myeongdong", "명동", "shopping", 37.5636, 126.9850, "Myeongdong", 4.3, 2, 90, "10:00", "22:00", ["beauty", "street-food", "night"]],
    ["006", "N Seoul Tower", "N서울타워", "viewpoint", 37.5512, 126.9882, "Namsan", 4.5, 2, 90, "10:00", "23:00", ["view", "night"], "N Seoul Tower"],
    ["007", "Dongdaemun Design Plaza", "동대문디자인플라자", "sight", 37.5665, 127.0092, "Dongdaemun", 4.4, 0, 60, "10:00", "20:00", ["architecture", "free", "night"]],
    ["008", "Cheonggyecheon Stream", "청계천", "park", 37.5690, 126.9780, "Jongno", 4.4, 0, 45, "00:00", "23:59", ["free", "elder-friendly", "night"]],
    ["009", "Hongdae", "홍대", "nightlife", 37.5563, 126.9220, "Hongdae", 4.4, 2, 120, "17:00", "02:00", ["music", "night"]],
    ["010", "Ikseon-dong", "익선동", "cafe", 37.5743, 126.9897, "Jongno", 4.3, 2, 60, "11:00", "22:00", ["hanok", "coffee", "photo"]],
    ["011", "Lotte World", "롯데월드", "play", 37.5111, 127.0980, "Jamsil", 4.4, 3, 360, "10:00", "21:00", ["kids", "full-day"], "Lotte World ticket"],
    ["012", "Tosokchon Samgyetang", "토속촌", "food", 37.5781, 126.9714, "Jongno", 4.2, 2, 50, "10:00", "22:00", ["korean", "local"]],
    ["013", "Myeongdong Kyoja", "명동교자", "food", 37.5625, 126.9856, "Myeongdong", 4.3, 1, 40, "10:30", "21:00", ["noodles", "cheap"]],
    ["014", "National Museum of Korea", "국립중앙박물관", "museum", 37.5240, 126.9804, "Yongsan", 4.7, 0, 150, "10:00", "18:00", ["history", "free", "rainy-day"]],
    ["015", "Yeouido Hangang Park", "여의도한강공원", "park", 37.5284, 126.9330, "Yeouido", 4.5, 0, 60, "00:00", "23:59", ["free", "nature", "kids"]],
    ["016", "Jinokdong Dakhanmari Alley", "진옥화할매원조닭한마리", "food", 37.5705, 127.0060, "Dongdaemun", 4.2, 1, 60, "10:30", "23:00", ["chicken", "local"]],
    ["017", "Hadongkwan Myeongdong", "하동관", "food", 37.5640, 126.9860, "Myeongdong", 4.3, 2, 40, "07:00", "16:00", ["gomtang", "local"]],
    ["018", "Mapo Jeong Daepo", "마포정대포", "food", 37.5450, 126.9510, "Mapo", 4.3, 2, 75, "16:00", "23:00", ["bbq", "night"]],
    ["019", "Osegyehyang", "오세계향", "food", 37.5745, 126.9855, "Insadong", 4.4, 1, 50, "11:30", "21:00", ["vegan", "vegetarian"]],
    ["020", "Yeonnam-dong cafes", "연남동", "cafe", 37.5620, 126.9250, "Hongdae", 4.4, 2, 60, "10:00", "22:00", ["coffee", "photo"]],
  ]),
};
