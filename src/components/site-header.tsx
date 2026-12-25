"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Icon } from "@/components/icon";
import { CitySelector } from "@/components/city-selector";
import { supportedCities } from "@/lib/restaurant-catalog";
import { updateDeliveryCity } from "@/lib/client-session";

const CITY_KEY = "twiggy.city";
const TOKEN_KEY = "twiggy.genie.token";

export function SiteHeader() {
  const pathname = usePathname();
  const [city, setCity] = useState<string>("Bengaluru");
  const [count, setCount] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const [cityBusy, setCityBusy] = useState(false);
  const [cityError, setCityError] = useState("");
  const isGenie = pathname === "/" || pathname === "/genie";
  const isExplore = pathname === "/restaurants" || pathname.startsWith("/restaurants/");
  const isGroups = pathname === "/groups" || pathname.startsWith("/groups/");
  const isWeather = pathname === "/weather";
  const isSaved = pathname === "/favorites";
  const isAccount = pathname === "/account";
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
  async function changeCity(value: string) {
    setCityBusy(true); setCityError("");
    try { await updateDeliveryCity(value); setCity(value); }
    catch (reason) { setCityError(reason instanceof Error ? reason.message : "Could not update your delivery city."); }
    finally { setCityBusy(false); }
  }
  return <header className="site-header"><div className="header-inner">
    <Link href="/" className="wordmark" aria-label="Twiggy home"><span className="brand-leaf">t</span>twiggy<span className="wordmark-period">.</span></Link>
    <nav className="desktop-nav" aria-label="Main navigation"><Link href="/genie" className={`nav-genie-link${isGenie ? " is-active" : ""}`} aria-current={isGenie ? "page" : undefined}><span className="nav-spark">✳</span> Genie</Link><Link href="/restaurants" className={isExplore ? "is-active" : undefined} aria-current={isExplore ? "page" : undefined}>Explore</Link><Link href="/groups" className={`nav-group-link${isGroups ? " is-active" : ""}`} aria-current={isGroups ? "page" : undefined}>Group orders</Link><Link href="/weather" className={isWeather ? "is-active" : undefined} aria-current={isWeather ? "page" : undefined}>Weather</Link><Link href="/favorites" className={isSaved ? "is-active" : undefined} aria-current={isSaved ? "page" : undefined}>Saved</Link></nav>
    <div className="header-actions"><CitySelector city={city} onChange={(value) => void changeCity(value)} disabled={cityBusy} />
      <Link href="/cart" className="header-icon-link" aria-label={`Cart, ${count} items`}><Icon name="bag" /><span className="header-cart-label">Cart</span><span className="header-count">{count}</span></Link>
      <Link href="/account" className={`header-account${isAccount ? " is-active" : ""}`} aria-current={isAccount ? "page" : undefined}>Account</Link>
      <Link href="/genie" className="header-cta">Start an order <Icon name="arrow" /></Link>
      <button className="mobile-menu" aria-label="Toggle navigation" aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)}><Icon name="menu" /></button>
    </div>
  </div>{cityError && <p className="city-update-error" role="alert">{cityError}</p>}{menuOpen && <nav className="mobile-nav" aria-label="Mobile navigation"><Link href="/genie" aria-current={isGenie ? "page" : undefined} className={isGenie ? "is-active" : undefined} onClick={() => setMenuOpen(false)}>Order with Genie</Link><Link href="/restaurants" aria-current={isExplore ? "page" : undefined} className={isExplore ? "is-active" : undefined} onClick={() => setMenuOpen(false)}>Explore restaurants</Link><Link href="/groups" aria-current={isGroups ? "page" : undefined} className={isGroups ? "is-active" : undefined} onClick={() => setMenuOpen(false)}>Group ordering</Link><Link href="/weather" aria-current={isWeather ? "page" : undefined} className={isWeather ? "is-active" : undefined} onClick={() => setMenuOpen(false)}>Weather picks</Link><Link href="/favorites" aria-current={isSaved ? "page" : undefined} className={isSaved ? "is-active" : undefined} onClick={() => setMenuOpen(false)}>Saved restaurants</Link><Link href="/orders" onClick={() => setMenuOpen(false)}>Order history</Link><Link href="/story" onClick={() => setMenuOpen(false)}>Our story</Link><Link href="/account" aria-current={isAccount ? "page" : undefined} className={isAccount ? "is-active" : undefined} onClick={() => setMenuOpen(false)}>Account & preferences</Link><Link href="/cart" onClick={() => setMenuOpen(false)}>Cart ({count})</Link></nav>}</header>;
}
