"use client";

import Link from "next/link";
import Image from "next/image";
import { useEffect, useMemo, useState } from "react";
import { Icon } from "@/components/icon";
import { SiteHeader } from "@/components/site-header";
import { displayRestaurantName, restaurantImage, dishImage, type Restaurant } from "@/lib/restaurant-catalog";
import { ensureSessionToken, notifyCartChanged } from "@/lib/client-session";

type Dish = { id: string; name: string; vegType: "veg" | "egg" | "nonveg"; jainFriendly: boolean; spiceLevel: number; allergens: string[]; price: number; prepMinutes: number; rating: number };
type Menu = { restaurant: Restaurant; dishes: Dish[]; error?: string };
type CartProblem = { error?: string; code?: string; details?: { currentRestaurant?: string; requestedRestaurant?: string; deliveryCity?: string; restaurantCity?: string } };

export function RestaurantDetail({ restaurantId }: { restaurantId: string }) {
  const [menu, setMenu] = useState<Menu | null>(null);
  const [error, setError] = useState("");
  const [cartProblem, setCartProblem] = useState<CartProblem | null>(null);
  const [conflictDishId, setConflictDishId] = useState("");
  const [notice, setNotice] = useState("");
  const [busyDish, setBusyDish] = useState("");
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [saved, setSaved] = useState(false);
  const [favoriteBusy, setFavoriteBusy] = useState(false);
  const [diet, setDiet] = useState("");
  const [maxPrice, setMaxPrice] = useState("");

  useEffect(() => {
    const query = new URLSearchParams();
    if (diet) query.set("diet", diet);
    if (maxPrice) query.set("maxPrice", maxPrice);
    void fetch(`/api/restaurants/${restaurantId}/menu${query.size ? `?${query}` : ""}`, { cache: "no-store" })
      .then(async (response) => {
        const data = await response.json() as Menu;
        if (!response.ok) throw new Error(data.error ?? "Menu unavailable");
        setMenu(data);
        setError("");
      })
      .catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "Menu unavailable"));
  }, [restaurantId, diet, maxPrice]);

  useEffect(() => {
    const token = localStorage.getItem("twiggy.genie.token");
    if (!token) return;
    void fetch("/api/favorites", { headers: { Authorization: `Bearer ${token}` } })
      .then((response) => response.ok ? response.json() as Promise<{ favorites: Array<{ id: string }> }> : null)
      .then((data) => { if (data) setSaved(data.favorites.some((item) => item.id === restaurantId)); })
      .catch(() => {});
  }, [restaurantId]);

  const priceRange = useMemo(() => menu?.dishes.length
    ? [Math.min(...menu.dishes.map((dish) => dish.price)), Math.max(...menu.dishes.map((dish) => dish.price))]
    : null, [menu]);

  async function add(dish: Dish) {
    setError("");
    setCartProblem(null);
    setNotice("");
    setBusyDish(dish.id);
    try {
      const token = await ensureSessionToken(menu?.restaurant.city ?? "Bengaluru");
      const quantity = quantities[dish.id] ?? 1;
      const response = await fetch("/api/cart/items", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ dishId: dish.id, quantity }),
      });
      const data = await response.json() as CartProblem;
      if (!response.ok) {
        if (data.code === "CART_RESTAURANT_MISMATCH" || data.code === "CART_CITY_MISMATCH") { setCartProblem(data); setConflictDishId(dish.id); }
        throw new Error(data.error ?? "Could not add this dish.");
      }
      notifyCartChanged();
      setNotice(`${quantity} × ${dish.name} added to your basket.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not add this dish.");
    } finally {
      setBusyDish("");
    }
  }

  async function clearAndAdd(dish: Dish) {
    setBusyDish(dish.id); setError(""); setCartProblem(null);
    try {
      const token = await ensureSessionToken(menu?.restaurant.city ?? "Bengaluru");
      const cleared = await fetch("/api/cart", { method: "DELETE", headers: { Authorization: `Bearer ${token}` } });
      const clearData = await cleared.json() as CartProblem;
      if (!cleared.ok) throw new Error(clearData.error ?? "Could not clear your basket.");
      const response = await fetch("/api/cart/items", { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ dishId: dish.id, quantity: quantities[dish.id] ?? 1 }) });
      const data = await response.json() as CartProblem;
      if (!response.ok) { if (data.code === "CART_RESTAURANT_MISMATCH" || data.code === "CART_CITY_MISMATCH") { setCartProblem(data); setConflictDishId(dish.id); } throw new Error(data.error ?? "Could not add this dish."); }
      notifyCartChanged(); setNotice(`${quantities[dish.id] ?? 1} × ${dish.name} added to your basket.`);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not add this dish."); }
    finally { setBusyDish(""); }
  }

  async function toggleFavorite() {
    setFavoriteBusy(true);
    setError("");
    try {
      const token = await ensureSessionToken(menu?.restaurant.city ?? "Bengaluru");
      const response = await fetch("/api/favorites", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ restaurantId, saved: !saved }),
      });
      const data = await response.json() as { error?: string };
      if (!response.ok) throw new Error(data.error ?? "Could not update favorites.");
      setSaved(!saved);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not update favorites.");
    } finally {
      setFavoriteBusy(false);
    }
  }

  return <><SiteHeader /><main className="wrap restaurant-detail-page">
    {error && !menu ? <section className="explore-state error-state" role="alert">{error}</section> : !menu ? <div className="explore-state"><span className="tool-spinner" /> Loading the full menu…</div> : <>
      <div className="restaurant-detail-hero">
        <div className="restaurant-detail-photo"><Image src={restaurantImage(menu.restaurant)} alt={`${menu.restaurant.cuisine} food served by ${menu.restaurant.name}`} fill sizes="(max-width: 760px) 100vw, 50vw" /><span className="restaurant-hero-label">A LOCAL KITCHEN IN {menu.restaurant.city.toUpperCase()}</span></div>
        <div className="restaurant-detail-copy">
          <Link href="/restaurants" className="text-link">← All restaurants</Link>
          <span className="eyebrow">{menu.restaurant.city} · {menu.restaurant.cuisine}</span>
          <h1>{displayRestaurantName(menu.restaurant.name)}</h1>
          <p>{menu.restaurant.description}</p>
          <div className="detail-meta"><span>★ {menu.restaurant.rating.toFixed(1)}</span><span>{menu.restaurant.open_hours}</span><span className={menu.restaurant.is_open ? "open-status" : "closed-status"}>{menu.restaurant.is_open ? "Open now" : "Closed · ordering unavailable"}</span>{priceRange && <span>Menu ₹{priceRange[0]}–₹{priceRange[1]}</span>}</div>
          <button className={`detail-favorite ${saved ? "is-saved" : ""}`} type="button" disabled={favoriteBusy} aria-pressed={saved} onClick={() => void toggleFavorite()}>{saved ? "♥ Saved to favourites" : "♡ Save to favourites"}</button>
        </div>
      </div>

      <div className="menu-title-row"><div><span className="eyebrow">THE FULL MENU · ACTUAL DATA</span><h2>Find your <em>next favourite</em></h2><p>{menu.dishes.length} dishes shown with supplied prices and details.</p></div><div className="menu-filters"><label>Diet<select value={diet} onChange={(event) => setDiet(event.target.value)}><option value="">All menu items</option><option value="veg">Vegetarian</option><option value="eggetarian">Eggetarian</option><option value="jain">Jain</option></select></label><label>Max price<select value={maxPrice} onChange={(event) => setMaxPrice(event.target.value)}><option value="">Any price</option><option value="150">₹150</option><option value="300">₹300</option><option value="500">₹500</option></select></label></div></div>
      {notice && <p className="inline-notice" role="status">{notice} <Link href="/cart">View basket →</Link></p>}
      {error && <p className="inline-error" role="alert">{error}</p>}
      {cartProblem?.code === "CART_RESTAURANT_MISMATCH" && <div className="cart-conflict" role="alert"><p>{cartProblem.error}</p><div><Link className="button button-quiet" href="/cart">View basket</Link><button className="button button-primary" type="button" disabled={!!busyDish} onClick={() => { const dish = menu.dishes.find((item) => item.id === conflictDishId); if (dish) void clearAndAdd(dish); }}>Clear basket and add this dish</button></div></div>}
      {cartProblem?.code === "CART_CITY_MISMATCH" && <div className="cart-conflict" role="alert"><p>{cartProblem.error}</p><p>Change delivery city to {cartProblem.details?.restaurantCity} with the header city selector, then try again.</p><Link className="button button-quiet" href="/cart">View basket</Link></div>}
      <div className="dish-grid">{menu.dishes.map((dish) => <article className="dish-card" key={dish.id}>
        <div className="dish-card-photo"><Image src={dishImage({ id: dish.id, name: dish.name, restaurantId: menu.restaurant.id, restaurantCuisine: menu.restaurant.cuisine })} alt={`${dish.name}, from ${menu.restaurant.cuisine} cuisine`} fill sizes="(max-width: 760px) 100vw, (max-width: 1050px) 50vw, 33vw" /><span className={`diet-badge ${dish.vegType}`}><i />{dish.vegType === "nonveg" ? "Non-veg" : dish.vegType === "egg" ? "Contains egg" : "Vegetarian"}</span><span className="dish-price">₹{dish.price}</span></div>
        <div className="dish-card-content"><div className="dish-card-heading"><h3>{dish.name}</h3><span>★ {dish.rating.toFixed(1)}</span></div><div className="dish-meta-line"><span>{dish.prepMinutes} min prep</span><span>Spice {dish.spiceLevel}/5</span></div>
          <div className="dish-tags">{dish.jainFriendly && <span className="jain-tag">Jain friendly</span>}{dish.allergens.length > 0 && <span className="allergen-tag">Contains {dish.allergens.join(", ")}</span>}{dish.allergens.length === 0 && <span>No listed allergens</span>}</div>
          <div className="dish-card-actions"><label className="dish-quantity">Qty<select aria-label={`Quantity for ${dish.name}`} value={quantities[dish.id] ?? 1} onChange={(event) => setQuantities((current) => ({ ...current, [dish.id]: Number(event.target.value) }))}>{[1, 2, 3, 4, 5].map((amount) => <option key={amount} value={amount}>{amount}</option>)}</select></label><button className="button button-primary dish-add" type="button" disabled={!menu.restaurant.is_open || busyDish === dish.id} onClick={() => void add(dish)}>{busyDish === dish.id ? "Adding…" : menu.restaurant.is_open ? "Add to basket" : "Unavailable"}<Icon name="plus" /></button></div>
        </div>
      </article>)}</div>
    </>}
  </main></>;
}
