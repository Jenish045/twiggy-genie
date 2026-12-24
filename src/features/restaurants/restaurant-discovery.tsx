"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { SiteHeader } from "@/components/site-header";
import { RestaurantCard } from "@/components/restaurant-card";
import { Icon } from "@/components/icon";
import { cuisines, supportedCities, type Restaurant } from "@/lib/restaurant-catalog";

type RestaurantRow = Restaurant & { minPrice: number | null; maxPrice: number | null };
const CITY_KEY = "twiggy.city";

export function RestaurantDiscovery() {
  const [city, setCity] = useState<string>("Bengaluru");
  const [cuisine, setCuisine] = useState("");
  const [query, setQuery] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [minRating, setMinRating] = useState("");
  const [vegetarian, setVegetarian] = useState(false);
  const [openOnly, setOpenOnly] = useState(false);
  const [sort, setSort] = useState("rating");
  const [rows, setRows] = useState<RestaurantRow[]>([]);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");

  // Sync selected city from the browser and listen for global navigation changes.
  useEffect(() => {
    const saved = localStorage.getItem(CITY_KEY);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (saved && (supportedCities as readonly string[]).includes(saved)) setCity(saved);
    const sync = (event: Event) => setCity((event as CustomEvent<string>).detail);
    window.addEventListener("twiggy:city", sync);
    return () => window.removeEventListener("twiggy:city", sync);
  }, []);

  // A filter change starts a new network request and immediately exposes its loading state.
  useEffect(() => {
    const controller = new AbortController(); const params = new URLSearchParams({ city });
    if (cuisine) params.set("cuisine", cuisine); if (query.trim()) params.set("q", query.trim());
    if (maxPrice) params.set("maxPrice", maxPrice); if (minRating) params.set("minRating", minRating);
    if (vegetarian) params.set("vegetarian", "true"); if (openOnly) params.set("open", "true");
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setBusy(true); setError("");
    const timeout = setTimeout(() => controller.abort(new DOMException("Restaurant search took too long. Please try again.", "TimeoutError")), 12_000);
    void fetch(`/api/restaurants?${params}`, { signal: controller.signal, cache: "no-store" }).then(async (response) => {
      const data = await response.json() as { restaurants?: RestaurantRow[]; error?: string };
      if (!response.ok) throw new Error(data.error ?? "Restaurant discovery is unavailable.");
      setRows(data.restaurants ?? []);
    }).catch((reason: unknown) => { if (reason instanceof DOMException && reason.name === "AbortError" && controller.signal.reason instanceof DOMException && controller.signal.reason.name !== "TimeoutError") return; setError(reason instanceof Error ? reason.message : "Restaurant discovery is unavailable."); setRows([]); }).finally(() => { clearTimeout(timeout); if (!controller.signal.aborted || controller.signal.reason instanceof DOMException && controller.signal.reason.name === "TimeoutError") setBusy(false); });
    return () => { clearTimeout(timeout); controller.abort(); };
  }, [city, cuisine, query, maxPrice, minRating, vegetarian, openOnly]);

  const sorted = useMemo(() => [...rows].sort((a, b) => sort === "rating" ? b.rating - a.rating : sort === "price" ? (a.minPrice ?? 99999) - (b.minPrice ?? 99999) : a.name.localeCompare(b.name)), [rows, sort]);
  return <><SiteHeader /><main className="discovery-page wrap"><div className="discovery-head"><div><span className="eyebrow">A GOOD PLACE TO START</span><h1>Something <em>delicious</em><br />is close by.</h1><p>Explore all the kitchens in {city}, or tell Genie what you have in mind.</p></div><Link href="/genie" className="genie-search"><Icon name="spark" /><span>Tell Genie what you’re craving…</span><Icon name="arrow" /></Link></div>
    <section className="explore-tools" aria-label="Restaurant filters"><label className="explore-search">Search restaurants<input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Name or cuisine" /></label>
      <label>Cuisine<select value={cuisine} onChange={(event) => setCuisine(event.target.value)}><option value="">All cuisines</option>{cuisines.map((value) => <option key={value}>{value}</option>)}</select></label>
      <label>Max dish price<select value={maxPrice} onChange={(event) => setMaxPrice(event.target.value)}><option value="">Any price</option><option value="150">Up to ₹150</option><option value="300">Up to ₹300</option><option value="500">Up to ₹500</option></select></label>
      <label>Minimum rating<select value={minRating} onChange={(event) => setMinRating(event.target.value)}><option value="">Any rating</option><option value="4">4.0+</option><option value="4.5">4.5+</option></select></label>
      <label>Sort by<select value={sort} onChange={(event) => setSort(event.target.value)}><option value="rating">Top rated</option><option value="price">Lowest menu price</option><option value="name">Name</option></select></label>
      <label className="filter-toggle"><input type="checkbox" checked={vegetarian} onChange={(event) => setVegetarian(event.target.checked)} /> Vegetarian options</label>
      <label className="filter-toggle"><input type="checkbox" checked={openOnly} onChange={(event) => setOpenOnly(event.target.checked)} /> Open now</label></section>
    <div className="discovery-filter-row"><div className="filter-chips"><button className={`filter-chip ${!cuisine ? "selected" : ""}`} onClick={() => setCuisine("")}>All cuisines</button>{cuisines.map((value) => <button key={value} className={`filter-chip ${cuisine === value ? "selected" : ""}`} onClick={() => setCuisine(cuisine === value ? "" : value)}>{value}</button>)}</div><span className="results-note"><b>{rows.length}</b> restaurants in {city}</span></div>
    {busy ? <div className="explore-state" aria-live="polite"><span className="tool-spinner" /> Finding good food in {city}…</div> : error ? <div className="explore-state error-state" role="alert">{error}<p>Check the database connection and try again.</p></div> : sorted.length ? <div className="restaurant-grid discovery-grid">{sorted.map((restaurant) => <RestaurantCard key={restaurant.id} restaurant={restaurant} />)}</div> : <div className="no-results"><span>✳</span><h2>No kitchens match those filters.</h2><p>Try another cuisine, or ask Genie to help you explore.</p><Link href="/genie" className="button button-primary">Ask Genie <Icon name="arrow" /></Link></div>}
    <section className="explore-weather-callout"><div><span className="eyebrow">A LITTLE WEATHER, A LOT OF INSPIRATION</span><h2>What tastes good <em>today?</em></h2><p>See real dishes picked for the weather in {city}.</p></div><Link className="button button-dark" href="/weather">Explore weather picks <Icon name="arrow" /></Link></section>
  </main></>;
}
