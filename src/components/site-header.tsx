"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Icon } from "@/components/icon";
import { CitySelector } from "@/components/city-selector";
import { supportedCities } from "@/lib/restaurant-catalog";

const CITY_KEY = "twiggy.city";
const TOKEN_KEY = "twiggy.genie.token";

export function SiteHeader() {
  const [city, setCity] = useState<string>("Bengaluru");
  const [count, setCount] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  // One-time browser preference hydration plus live cross-page city synchronization.
  useEffect(() => {
    const saved = localStorage.getItem(CITY_KEY);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (saved && (supportedCities as readonly string[]).includes(saved)) setCity(saved);
    const sync = (event: Event) => setCity((event as CustomEvent<string>).detail);
    window.addEventListener("twiggy:city", sync);
    const refreshCount = () => { const token = localStorage.getItem(TOKEN_KEY); if (token) void fetch("/api/cart", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }).then((r) => r.ok ? r.json() : null).then((data) => { if (data?.items) setCount(data.items.reduce((sum: number, row: { item: { quantity: number } }) => sum + row.item.quantity, 0)); }).catch(() => {}); };
    refreshCount(); window.addEventListener("twiggy:cart", refreshCount);
    return () => { window.removeEventListener("twiggy:city", sync); window.removeEventListener("twiggy:cart", refreshCount); };
  }, []);
  function changeCity(value: string) {
    setCity(value); localStorage.setItem(CITY_KEY, value); window.dispatchEvent(new CustomEvent("twiggy:city", { detail: value }));
    const token = localStorage.getItem(TOKEN_KEY);
    if (token) void fetch("/api/profile", { method: "PATCH", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ city: value }) }).catch(() => {});
  }
  return <header className="site-header"><div className="header-inner">
    <Link href="/" className="wordmark" aria-label="Twiggy home"><span className="brand-leaf">t</span>twiggy<span className="wordmark-period">.</span></Link>
    <nav className="desktop-nav" aria-label="Main navigation"><Link href="/genie" className="nav-genie-link"><span className="nav-spark">✳</span> Genie</Link><Link href="/restaurants">Explore</Link><Link href="/groups" className="nav-group-link">Group orders</Link><Link href="/weather">Weather</Link><Link href="/favorites">Saved</Link></nav>
    <div className="header-actions"><CitySelector city={city} onChange={changeCity} />
      <Link href="/cart" className="header-icon-link" aria-label={`Cart, ${count} items`}><Icon name="bag" /><span className="header-cart-label">Cart</span><span className="header-count">{count}</span></Link>
      <Link href="/account" className="header-account">Account</Link>
      <Link href="/genie" className="header-cta">Start an order <Icon name="arrow" /></Link>
      <button className="mobile-menu" aria-label="Toggle navigation" aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)}><Icon name="menu" /></button>
    </div>
  </div>{menuOpen && <nav className="mobile-nav" aria-label="Mobile navigation"><Link href="/genie" onClick={() => setMenuOpen(false)}>Order with Genie</Link><Link href="/restaurants" onClick={() => setMenuOpen(false)}>Explore restaurants</Link><Link href="/groups" onClick={() => setMenuOpen(false)}>Group ordering</Link><Link href="/weather" onClick={() => setMenuOpen(false)}>Weather picks</Link><Link href="/favorites" onClick={() => setMenuOpen(false)}>Saved restaurants</Link><Link href="/orders" onClick={() => setMenuOpen(false)}>Order history</Link><Link href="/story" onClick={() => setMenuOpen(false)}>Our story</Link><Link href="/account" onClick={() => setMenuOpen(false)}>Account & preferences</Link><Link href="/cart" onClick={() => setMenuOpen(false)}>Cart ({count})</Link></nav>}</header>;
}
