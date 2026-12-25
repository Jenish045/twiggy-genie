"use client";
import Link from "next/link";
import Image from "next/image";
import { useEffect, useState } from "react";
import { displayRestaurantName, restaurantImage, type Restaurant } from "@/lib/restaurant-catalog";
import { ensureSessionToken } from "@/lib/client-session";
import { Icon } from "@/components/icon";

type CardRestaurant = Restaurant & { minPrice?: number | null; maxPrice?: number | null; etaMinutes?: number | null };

export function RestaurantCard({ restaurant, onSavedChange }: { restaurant: CardRestaurant; index?: number; onSavedChange?: (id: string, saved: boolean) => void }) {
  const [saved, setSaved] = useState(false);
  const [pending, setPending] = useState(false);
  useEffect(() => {
    const token = localStorage.getItem("twiggy.genie.token"); if (!token) return;
    void fetch("/api/favorites", { headers: { Authorization: `Bearer ${token}` } }).then((response) => response.ok ? response.json() as Promise<{ favorites: Array<{ id: string }> }> : null).then((data) => { if (data) setSaved(data.favorites.some((item) => item.id === restaurant.id)); }).catch(() => {});
  }, [restaurant.id, restaurant.city]);
  async function toggleFavorite(event: React.MouseEvent<HTMLButtonElement>) {
    event.preventDefault(); event.stopPropagation(); setPending(true);
    try {
      const token = await ensureSessionToken(restaurant.city);
      const response = await fetch("/api/favorites", { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId: restaurant.id, saved: !saved }) });
      if (!response.ok) throw new Error("Could not update saved restaurants."); setSaved(!saved); onSavedChange?.(restaurant.id, !saved);
    } catch { /* The card stays usable even when saved-list storage is unavailable. */ }
    finally { setPending(false); }
  }
  const price = restaurant.minPrice != null && restaurant.maxPrice != null ? `₹${restaurant.minPrice}–₹${restaurant.maxPrice}` : restaurant.price_band ? "₹".repeat(restaurant.price_band) : "Menu prices on restaurant page";
  return <article className="restaurant-card">
    <Link href={`/restaurants/${restaurant.id}`} className="restaurant-card-link" aria-label={`View ${restaurant.name}`}>
      <div className="restaurant-image">
        <Image src={restaurantImage(restaurant)} alt={`${restaurant.cuisine} food served by ${restaurant.name}`} fill sizes="(max-width: 760px) 100vw, (max-width: 1100px) 50vw, 33vw" />
        <span className="photo-tag">{restaurant.cuisine}</span>
      </div>
      <div className="restaurant-info"><div className="restaurant-title-row"><h3>{displayRestaurantName(restaurant.name)}</h3><span className="rating">★ {restaurant.rating.toFixed(1)}</span></div>
        <p>{restaurant.city} <span>·</span> {price}</p>
        <div className="restaurant-meta">{restaurant.etaMinutes ? <span><Icon name="clock" /> {restaurant.etaMinutes} min</span> : null}<span className={restaurant.is_open ? "open-status" : "closed-status"}>{restaurant.is_open ? "Open now" : "Closed"}</span></div>
      </div>
    </Link>
    <button className={`save-mark ${saved ? "is-saved" : ""}`} type="button" disabled={pending} onClick={toggleFavorite} aria-label={saved ? "Remove from saved restaurants" : "Save restaurant"} aria-pressed={saved}>{saved ? "♥" : "♡"}</button>
  </article>;
}
