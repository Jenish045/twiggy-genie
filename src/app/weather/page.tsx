"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { SiteHeader } from "@/components/site-header";
import { CitySelector } from "@/components/city-selector";
import { dishImage, supportedCities } from "@/lib/restaurant-catalog";
import { ensureSessionToken, notifyCartChanged, updateDeliveryCity } from "@/lib/client-session";

type Result = {
  city: string;
  weather: { temperature: number; summary: string; cached: boolean; forecast?: { temperatureHigh: number; temperatureLow: number; precipitationProbability: number } } | null;
  recommendations: Array<{ dishId: string; dishName: string; price: number; restaurantId: string; restaurantName: string; cuisine: string; restaurantRating: number; dishRating: number; spiceLevel: string; prepMinutes: number; reason: string }>;
  attribution: string;
};

export default function WeatherPage() {
  const [city, setCity] = useState("Bengaluru");
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState("");
  const [cityBusy, setCityBusy] = useState(false);
  const [budget, setBudget] = useState("");
  const [allergens, setAllergens] = useState("");

  useEffect(() => {
    const initial = localStorage.getItem("twiggy.city");
    // One-time hydration from the browser's shared city preference.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (initial && (supportedCities as readonly string[]).includes(initial)) setCity(initial);
    const sync = (event: Event) => setCity((event as CustomEvent<string>).detail);
    window.addEventListener("twiggy:city", sync);
    return () => window.removeEventListener("twiggy:city", sync);
  }, []);

  async function load() {
    setBusy(true); setError("");
    try {
      const query = new URLSearchParams({ city });
      if (budget) query.set("maxBudget", budget);
      const exclusions = allergens.split(",").map((x) => x.trim().toLowerCase()).filter(Boolean);
      if (exclusions.length) query.set("allergens", exclusions.join(","));
      const token = await ensureSessionToken(city);
      const response = await fetch(`/api/weather?${query}`, { headers: { Authorization: `Bearer ${token}` } });
      const data = await response.json() as Result & { error?: string };
      if (!response.ok) throw new Error(data.error ?? "Weather unavailable");
      setResult(data);
    } catch (e) { setError(e instanceof Error ? e.message : "Weather unavailable"); }
    finally { setBusy(false); }
  }

  async function add(dishId: string) {
    setAdding(dishId); setError("");
    try {
      const token = await ensureSessionToken(city);
      const response = await fetch("/api/cart/items", { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ dishId, quantity: 1 }) });
      const data = await response.json() as { error?: string };
      if (!response.ok) throw new Error(data.error ?? "Could not add dish");
      notifyCartChanged();
    } catch (e) { setError(e instanceof Error ? e.message : "Could not add dish"); }
    finally { setAdding(""); }
  }

  return <><SiteHeader/><main className="workspace-page weather-page wrap">
    <header className="workspace-intro"><span className="eyebrow">WEATHER PICKS</span><h1>Good food for <em>today’s weather.</em></h1><p>Live conditions shape these picks from open restaurants and real menus. Your saved dietary and allergen settings are applied.</p></header>
    <section className="weather-controls" aria-label="Recommendation preferences">
      <div className="weather-city-choice"><label className="field-label">City</label><CitySelector city={city} disabled={cityBusy} onChange={(value) => { setCityBusy(true); setError(""); void updateDeliveryCity(value).then(() => { setCity(value); setResult(null); }).catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "Could not update your delivery city.")).finally(() => setCityBusy(false)); }} /></div>
      <label className="weather-field">Budget cap <span>₹</span><input inputMode="numeric" value={budget} onChange={(e) => setBudget(e.target.value.replace(/\D/g, ""))} placeholder="Any budget" aria-label="Optional budget cap in rupees" /></label>
      <label className="weather-field">Exclude extra allergens<input value={allergens} onChange={(e) => setAllergens(e.target.value)} placeholder="e.g. peanut, dairy" /></label>
      <button className="button button-primary weather-submit" type="button" onClick={() => void load()} disabled={busy}>{busy ? "Checking conditions…" : "Find weather picks"}</button>
    </section>
    {error && <p className="weather-error" role="alert">{error}</p>}
    {result && <section className="weather-results" aria-live="polite">
      <header className="weather-summary"><div><span className="eyebrow">{result.city} · RIGHT NOW</span><h2>{result.weather ? `${result.weather.summary}, ${result.weather.temperature}°C` : "Current weather is temporarily unavailable"}</h2>{result.weather?.cached && <small>Showing recently cached conditions</small>}</div>{result.weather?.forecast && <div className="weather-forecast"><span>Today’s forecast</span><b>{result.weather.forecast.temperatureLow}°–{result.weather.forecast.temperatureHigh}°C</b><small>{result.weather.forecast.precipitationProbability}% chance of precipitation</small></div>}</header>
      <div className="weather-results-heading"><div><span className="eyebrow">OPEN NEAR YOU</span><h2>Weather-aware menu picks</h2></div><Link href="/restaurants">Explore all restaurants →</Link></div>
      {result.recommendations.length ? <div className="weather-card-grid">{result.recommendations.map((item) => <article className="weather-dish-card" key={item.dishId}><div className="weather-dish-art"><Image src={dishImage({ id: item.dishId, name: item.dishName, restaurantId: item.restaurantId, restaurantCuisine: item.cuisine })} alt={item.dishName} fill sizes="(max-width: 600px) 100vw, (max-width: 1000px) 50vw, 360px"/><span>{item.cuisine}</span><span className="weather-dish-rating">★ {item.dishRating.toFixed(1)}</span></div><div className="weather-dish-copy"><span className="eyebrow">{item.restaurantName}</span><h3>{item.dishName}</h3><p>{item.cuisine} · Restaurant ★ {item.restaurantRating.toFixed(1)}</p><p className="weather-reason">{item.reason}</p><div className="weather-card-footer"><strong>₹{item.price}</strong><Link href={`/restaurants/${item.restaurantId}`}>Menu</Link><button className="button button-primary" type="button" disabled={adding === item.dishId} onClick={() => void add(item.dishId)}>{adding === item.dishId ? "Adding…" : "Add to basket"}</button></div></div></article>)}</div> : <div className="weather-empty"><h3>{result.weather ? "No matching dishes found" : "Weather picks unavailable right now"}</h3><p>{result.weather ? "Try a higher budget or fewer extra allergen exclusions." : "Please try again shortly. Your saved preferences remain in effect."}</p></div>}
      <small className="weather-attribution">{result.attribution}</small>
    </section>}
  </main></>;
}
