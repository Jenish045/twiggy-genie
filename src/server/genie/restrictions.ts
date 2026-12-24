import type { RequestRestrictions } from "@/server/genie/agent-tools";
const allergenAliases: Array<[string, RegExp]> = [
  ["peanut", /\bpeanuts?\b|\bgroundnuts?\b/i], ["tree_nut", /\bnuts?\b|\balmonds?\b|\bcashews?\b|\bwalnuts?\b/i],
  ["dairy", /\bdairy\b|\bmilk\b|\blactose\b/i], ["egg", /\beggs?\b/i], ["gluten", /\bgluten\b|\bwheat\b/i],
  ["shellfish", /\bshellfish\b|\bshrimp\b|\bprawns?\b|\bcrab\b/i], ["soy", /\bsoy\b|\bsoya\b/i],
];
export function requestRestrictions(message: string): RequestRestrictions {
  const diet = /\b(jain)\b/i.test(message) ? "jain" : /\b(eggetarian|egg[- ]eaterian)\b/i.test(message) ? "eggetarian" : /\b(non[- ]?veg(?:etarian)?)\b/i.test(message) ? "nonveg" : /\b(vegan|vegetarian|veg|meat[- ]free|no meat)\b/i.test(message) ? "veg" : undefined;
  const restrictionLanguage = /\b(no|without|avoid|exclude|allergic|allergy|allergies|intolerant|cannot eat|can't eat|free of|free from)\b/i;
  const allergens = allergenAliases.filter(([, pattern]) => {
    const match = pattern.exec(message); if (!match || match.index === undefined) return false;
    const nearby = message.slice(Math.max(0, match.index - 32), Math.min(message.length, match.index + match[0].length + 24));
    return restrictionLanguage.test(nearby);
  }).map(([name]) => name);
  const budgetMatch = message.match(/(?:under|below|up to|less than|budget(?: of)?|maximum of)\s*(?:₹|rs\.?\s*)?([\d,]+)|₹\s*([\d,]+)/i);
  const budgetText = budgetMatch?.[1] ?? budgetMatch?.[2];
  const budget = budgetText ? Number(budgetText.replace(/,/g, "")) : undefined;
  return { diet, allergens, ...(budget && Number.isSafeInteger(budget) ? { maxBudget: budget } : {}) };
}
