/**
 * Facts about a meal that contradict what the traveller eats. Only plain words
 * in the restaurant's name and its listed dishes: it can't see a menu, so
 * finding nothing never means a place is safe.
 */
type Diet = "vegetarian" | "vegan" | "halal" | "no-pork" | "no-beef";

const BEEF = /\b(beef|steaks?|wagyu|brisket|oxtail|bulgogi|gyudon)\b|牛肉|牛排|牛杂|牛腩|肥牛/i;
const PORK = /\b(pork|ham|bacon|lard|char siu|tonkatsu|tonkotsu|prosciutto|jam[oó]n)\b|猪|排骨|火腿|叉烧|とんかつ/i;
const MEAT = /\b(chicken|duck|goose|lamb|mutton|goat|meat|fish|shrimps?|prawns?|crab|squid|seafood)\b|鸡肉|鸭|羊肉|鱼|虾|蟹/i;
const HALAL = /\b(halal|muslim)\b|清真/i;
/** "Non-beef dishes", "vegetarian mapo tofu": says the opposite of what the word alone would. */
const WITHOUT = /\b(no|non|without|vegetarian|vegan|veggie|plant-based|mock)\b|\b\w+-free\b|素/i;

const RULES: Record<Diet, { has: RegExp[]; what: string }> = {
  "no-beef": { has: [BEEF], what: "eats no beef" },
  "no-pork": { has: [PORK], what: "eats no pork" },
  halal: { has: [PORK], what: "eats halal" },
  vegetarian: { has: [BEEF, PORK, MEAT], what: "is vegetarian" },
  vegan: { has: [BEEF, PORK, MEAT], what: "is vegan" },
};

export function dietConflicts(meal: { name: string; localName?: string; dishes: string[] }, diets: string[]): string[] {
  const out: string[] = [];
  const name = [meal.name, meal.localName ?? ""].join(" ");
  for (const diet of diets) {
    const rule = RULES[diet as Diet];
    if (!rule) continue;
    const hit = (s: string) => !WITHOUT.test(s) && rule.has.some((r) => r.test(s));
    const dishes = meal.dishes.filter(hit);
    if (dishes.length > 0) out.push(`is listed for ${dishes.join(", ")}, and the traveller ${rule.what}`);
    else if (hit(name)) out.push(`names meat the traveller does not eat (the traveller ${rule.what})`);
  }
  // Halal rules out pork, not beef: beef and lamb are what these kitchens are known for.
  if (diets.includes("no-beef") && !diets.includes("halal") && HALAL.test(name)) {
    out.push("is a halal restaurant; halal kitchens commonly serve beef, and the traveller eats no beef");
  }
  return out;
}
