"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { SiteHeader } from "@/components/site-header";
import { Icon } from "@/components/icon";
import { ensureSessionToken } from "@/lib/client-session";
import { displayRestaurantName, restaurantImage, type Restaurant } from "@/lib/restaurant-catalog";

type Favorite = Restaurant & { minPrice?: number | null; maxPrice?: number | null; etaMinutes?: number | null };

export default function FavoritesPage() {
  const [favorites, setFavorites] = useState<Favorite[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const token = await ensureSessionToken(localStorage.getItem("twiggy.city") ?? "Bengaluru");
        const response = await fetch("/api/favorites", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
        const data = await response.json() as { favorites?: Favorite[]; error?: string };
        if (!response.ok) throw new Error(data.error ?? "Could not load saved restaurants.");
        if (active) setFavorites(data.favorites ?? []);
      } catch (reason) {
        if (active) setError(reason instanceof Error ? reason.message : "Could not load saved restaurants.");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, []);

  async function remove(restaurantId: string) {
    try {
      const token = await ensureSessionToken();
      const response = await fetch("/api/favorites", { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId, saved: false }) });
      if (!response.ok) throw new Error("Could not update your saved restaurants.");
      setFavorites((current) => current.filter((item) => item.id !== restaurantId));
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not update your saved restaurants."); }
  }

  return <><SiteHeader /><main className="wrap favorites-page">
    <header className="favorites-intro"><span className="eyebrow">YOUR SAVED TABLE</span><h1>Places to <em>come back to.</em></h1><p>Your favourite kitchens, ready when the craving returns.</p></header>
    {error && <p className="inline-error" role="alert">{error}</p>}
    {loading ? <div className="favorites-skeleton" aria-label="Loading favourites"><span /><span /><span /></div> : favorites.length ? <section className="favorite-grid" aria-label="Saved restaurants">{favorites.map((restaurant) => <article className="favorite-card" key={restaurant.id}>
      <Link href={`/restaurants/${restaurant.id}`} className="favorite-card-link"><div className="favorite-photo"><Image src={restaurantImage(restaurant)} alt={`${restaurant.cuisine} food served by ${restaurant.name}`} fill sizes="(max-width: 700px) 100vw, (max-width: 1050px) 50vw, 33vw" /><span>{restaurant.cuisine}</span></div><div className="favorite-copy"><div><h2>{displayRestaurantName(restaurant.name)}</h2><strong>★ {restaurant.rating.toFixed(1)}</strong></div><p>{restaurant.city}{restaurant.minPrice != null && restaurant.maxPrice != null ? ` · ₹${restaurant.minPrice}–₹${restaurant.maxPrice}` : ""}</p><small className={restaurant.is_open ? "open-status" : "closed-status"}>{restaurant.is_open ? "Open now" : "Closed"}{restaurant.etaMinutes ? ` · ${restaurant.etaMinutes} min` : ""}</small></div></Link>
      <button type="button" className="favorite-remove" onClick={() => void remove(restaurant.id)} aria-label={`Remove ${restaurant.name} from favourites`}>♥</button>
    </article>)}</section> : <section className="favorites-empty"><span aria-hidden="true">♡</span><h2>Your saved list is ready for good food.</h2><p>Tap the heart on any restaurant to keep it here.</p><Link href="/restaurants" className="button button-primary">Explore restaurants <Icon name="arrow" /></Link></section>}
  </main></>;
}
