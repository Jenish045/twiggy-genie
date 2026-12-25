export type WeatherFacts = { temperature: number; precipitation: number; rain: number; code: number };
export function effectiveWeatherBudget(saved?: number | null, requested?: number) {
  if (saved == null) return requested;
  if (requested === undefined) return saved;
  return Math.min(saved, requested);
}
export function recommendScore(name: string, weather: WeatherFacts) {
  const n = name.toLowerCase(); const rain = weather.rain > 0 || weather.precipitation > 0 || [51, 53, 55, 61, 63, 65, 80, 81, 82, 95].includes(weather.code);
  if (rain && /soup|rasam|dal|khichdi|stew|curry|tea|coffee|broth/.test(n)) return { score: 5, reason: "Rainy weather; this menu item name identifies a warm comfort dish." };
  if (weather.temperature >= 30 && /salad|juice|lassi|curd|yogurt|raita|lemon|lime|smoothie|ice cream|kulfi|coconut water/.test(n)) return { score: 5, reason: "Hot weather; the menu name identifies a refreshing option." };
  if (weather.temperature < 18 && /soup|rasam|dal|khichdi|stew|curry|tea|coffee|broth/.test(n)) return { score: 5, reason: "Cool weather; this menu item name identifies a warm option." };
  return { score: 1, reason: "Weather category is not inferable from this menu name; recommended by restaurant and dish ratings." };
}
