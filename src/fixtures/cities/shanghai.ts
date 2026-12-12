import { rows } from "./types";

/**
 * Sample curated starter list for Shanghai, used as the proof-of-concept trip.
 * Coordinates are WGS-84 and approximate. Hand-check hours and prices before launch.
 */
export const shanghai = {
  city: "Shanghai",
  aliases: ["shanghai", "上海"],
  country: "CN",
  currency: "CNY",
  center: { lat: 31.2304, lng: 121.4737 },
  areas: [
    { name: "People's Square", lat: 31.2323, lng: 121.4752 },
    { name: "The Bund", lat: 31.2380, lng: 121.4880 },
    { name: "Jing'an Temple", lat: 31.2235, lng: 121.4456 },
    { name: "Xintiandi", lat: 31.2194, lng: 121.4753 },
    { name: "Lujiazui", lat: 31.2380, lng: 121.5020 },
  ],
  places: rows("sha", [
    ["001", "The Bund", "外滩", "sight", 31.2400, 121.4900, "The Bund", 4.7, 0, 60, "00:00", "23:59", ["photo", "night", "free"]],
    ["002", "Yu Garden", "豫园", "sight", 31.2272, 121.4921, "Old City", 4.5, 1, 90, "09:00", "17:00", ["photo", "history"], "Yu Garden ticket"],
    ["003", "Nanxiang Steamed Bun", "南翔馒头店", "food", 31.2276, 121.4915, "Old City", 4.1, 2, 45, "08:00", "21:00", ["xiaolongbao", "local"]],
    ["004", "Shanghai Museum", "上海博物馆", "museum", 31.2284, 121.4755, "People's Square", 4.7, 0, 120, "09:00", "17:00", ["history", "free", "rainy-day"]],
    ["005", "People's Park", "人民公园", "park", 31.2327, 121.4730, "People's Square", 4.3, 0, 40, "06:00", "18:00", ["free", "elder-friendly"]],
    ["006", "Tianzifang", "田子坊", "shopping", 31.2087, 121.4697, "Dapuqiao", 4.2, 2, 75, "10:00", "22:00", ["lanes", "photo"]],
    ["007", "Xintiandi", "新天地", "shopping", 31.2194, 121.4753, "Xintiandi", 4.4, 3, 75, "10:00", "23:00", ["shikumen", "night"]],
    ["008", "Wukang Mansion", "武康大楼", "sight", 31.2047, 121.4400, "Former French Concession", 4.4, 0, 30, "00:00", "23:59", ["photo", "free"]],
    ["009", "Jing'an Temple", "静安寺", "sight", 31.2235, 121.4456, "Jing'an Temple", 4.5, 1, 45, "07:30", "17:00", ["temple", "photo"], "Jing'an Temple ticket"],
    ["010", "Oriental Pearl Tower", "东方明珠", "viewpoint", 31.2397, 121.4998, "Lujiazui", 4.3, 3, 90, "09:00", "21:30", ["view", "kids"], "Oriental Pearl Tower"],
    ["011", "Shanghai Tower observation deck", "上海中心", "viewpoint", 31.2335, 121.5055, "Lujiazui", 4.6, 3, 75, "09:00", "21:00", ["view", "photo"], "Shanghai Tower observation deck"],
    ["012", "Fuxing Park", "复兴公园", "park", 31.2173, 121.4690, "Xintiandi", 4.4, 0, 40, "06:00", "18:00", ["free", "elder-friendly", "local"]],
    ["013", "Lao Zheng Xing", "老正兴", "food", 31.2350, 121.4790, "People's Square", 4.2, 2, 60, "11:00", "21:00", ["shanghainese", "local"]],
    ["014", "Jia Jia Tang Bao", "佳家汤包", "food", 31.2340, 121.4740, "People's Square", 4.3, 1, 40, "07:00", "19:00", ["xiaolongbao", "cheap"]],
    ["015", "Columbia Circle", "上生新所", "sight", 31.2060, 121.4250, "Changning", 4.4, 0, 60, "10:00", "22:00", ["photo", "architecture", "free"]],
    ["016", "Century Park", "世纪公园", "park", 31.2165, 121.5500, "Pudong", 4.4, 1, 90, "07:00", "18:00", ["kids", "nature"]],
    ["017", "Din Tai Fung Xintiandi", "鼎泰丰", "food", 31.2190, 121.4760, "Xintiandi", 4.4, 3, 60, "11:00", "21:30", ["xiaolongbao", "kid-friendly"]],
    ["018", "Bar Rouge", undefined, "nightlife", 31.2400, 121.4890, "The Bund", 4.0, 4, 90, "18:00", "02:00", ["rooftop", "view", "night"]],
    ["019", "Shanghai Disneyland", "上海迪士尼乐园", "play", 31.1440, 121.6570, "Pudong", 4.5, 4, 480, "08:30", "20:30", ["kids", "full-day"], "Shanghai Disneyland ticket"],
    ["020", "Nanjing Road Pedestrian Street", "南京路步行街", "shopping", 31.2350, 121.4800, "People's Square", 4.3, 2, 60, "10:00", "22:00", ["night", "free"]],
    ["021", "Manner Coffee Jing'an", undefined, "cafe", 31.2240, 121.4470, "Jing'an Temple", 4.3, 1, 30, "07:30", "19:00", ["coffee"]],
    ["022", "Yang's Fried Dumplings", "小杨生煎", "food", 31.2335, 121.4760, "People's Square", 4.2, 1, 30, "08:00", "21:00", ["shengjian", "cheap"]],
    ["023", "Shanghai Natural History Museum", "上海自然博物馆", "museum", 31.2350, 121.4590, "Jing'an", 4.6, 1, 120, "09:00", "17:15", ["kids", "rainy-day"], "Shanghai Natural History Museum"],
    ["024", "Lost Heaven Bund", "花马天堂", "food", 31.2370, 121.4880, "The Bund", 4.4, 3, 75, "11:30", "22:30", ["yunnan", "vegetarian-option"]],
    ["025", "Lanxin Restaurant", "兰心餐厅", "food", 31.2155, 121.4620, "Former French Concession", 4.3, 2, 60, "11:00", "21:30", ["shanghainese", "local"]],
    ["026", "Wujiang Road food street", "吴江路", "food", 31.2310, 121.4610, "Jing'an", 4.1, 1, 45, "10:00", "22:00", ["street-food", "cheap"]],
    ["027", "Godly Vegetarian", "功德林", "food", 31.2345, 121.4710, "People's Square", 4.2, 2, 60, "11:00", "21:00", ["vegetarian", "vegan"]],
    ["028", "Ferguson Lane", "武康庭", "cafe", 31.2057, 121.4405, "Former French Concession", 4.3, 2, 45, "09:00", "22:00", ["coffee", "brunch", "photo"]],
  ]),
};
