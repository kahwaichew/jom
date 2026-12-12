import type { Budget, Focus, Pace } from "@/lib/domain/schemas";

export const COUNTRIES: { code: string; name: string }[] = [
  { code: "AU", name: "Australia" },
  { code: "CN", name: "China (mainland)" },
  { code: "FR", name: "France" },
  { code: "DE", name: "Germany" },
  { code: "HK", name: "Hong Kong" },
  { code: "ID", name: "Indonesia" },
  { code: "IT", name: "Italy" },
  { code: "JP", name: "Japan" },
  { code: "MY", name: "Malaysia" },
  { code: "SG", name: "Singapore" },
  { code: "KR", name: "South Korea" },
  { code: "ES", name: "Spain" },
  { code: "TW", name: "Taiwan" },
  { code: "TH", name: "Thailand" },
  { code: "GB", name: "United Kingdom" },
  { code: "US", name: "United States" },
  { code: "VN", name: "Vietnam" },
];

export const PACES: { value: Pace; label: string; hint: string }[] = [
  { value: "relaxed", label: "Relaxed", hint: "3 stops a day" },
  { value: "normal", label: "Balanced", hint: "5 stops a day" },
  { value: "packed", label: "Packed", hint: "7 stops a day" },
];

export const FOCUSES: { value: Focus; label: string }[] = [
  { value: "food", label: "Food" },
  { value: "sights", label: "Sights" },
  { value: "photo", label: "Photo spots" },
  { value: "nature", label: "Parks" },
  { value: "shopping", label: "Shopping" },
  { value: "play", label: "Play" },
  { value: "night", label: "Nightlife" },
];

export const BUDGETS: { value: Budget; label: string }[] = [
  { value: "low", label: "Save" },
  { value: "mid", label: "Mid" },
  { value: "high", label: "Treat" },
];

export const DIETARY = ["vegetarian", "vegan", "halal", "no-pork", "no-beef"] as const;
