"use client";
import Link from "next/link";
import Image from "next/image";
import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { SiteHeader } from "@/components/site-header";
import { RestaurantCard } from "@/components/restaurant-card";
import { Icon } from "@/components/icon";
import type { Restaurant } from "@/lib/restaurant-catalog";

const categories = ["North Indian", "South Indian", "Biryani", "Chinese", "Healthy", "Street Food"];
const categoryPhotos = ["/food/curry.jpg", "/food/dosa.jpg", "/food/biryani.jpg", "/food/noodles.jpg", "/food/salad.jpg", "/food/street-food.jpg"];

export function LandingPage() {
  const router = useRouter();
  const [genieDraft, setGenieDraft] = useState("");
  const [featuredRestaurants, setFeaturedRestaurants] = useState<Restaurant[]>([]);
  const [featuredLoading, setFeaturedLoading] = useState(true);
  const [featuredError, setFeaturedError] = useState(false);
  function openGenie(event: FormEvent<HTMLFormElement>) { event.preventDefault(); const prompt = genieDraft.trim(); if (!prompt) return; sessionStorage.setItem("twiggy.genie.draft", prompt); router.push("/genie"); }
  useEffect(() => {
    const load = (city = localStorage.getItem("twiggy.city") ?? "Bengaluru") => { setFeaturedLoading(true); setFeaturedError(false); void fetch(`/api/restaurants?city=${encodeURIComponent(city)}`, { cache: "no-store", signal: AbortSignal.timeout(10_000) }).then((response) => { if (!response.ok) throw new Error("Featured kitchens are unavailable."); return response.json(); }).then((data: { restaurants?: Restaurant[] }) => setFeaturedRestaurants((data.restaurants ?? []).slice(0, 6))).catch(() => { setFeaturedRestaurants([]); setFeaturedError(true); }).finally(() => setFeaturedLoading(false)); };
    load(); const sync = (event: Event) => load((event as CustomEvent<string>).detail); window.addEventListener("twiggy:city", sync); return () => window.removeEventListener("twiggy:city", sync);
  }, []);
  return <><SiteHeader /><main>
    <section className="home-genie-hero wrap"><div className="home-genie-copy"><span className="eyebrow"><span className="eyebrow-dot" /> GENIE-POWERED FOOD ORDERING</span>
      <h1>Tell Genie<br />what feels <em>good.</em></h1><p className="hero-description">A craving, a dietary preference, a budget, a dish to compare. Genie checks real menus in your city and keeps you in control of the order.</p>
      <form className="homepage-genie-input" onSubmit={openGenie}><label className="sr-only" htmlFor="homepage-genie-prompt">Tell Genie what you are craving</label><Icon name="spark" /><input id="homepage-genie-prompt" value={genieDraft} onChange={(event) => setGenieDraft(event.target.value)} placeholder="What sounds good right now?" /><button type="submit" aria-label="Ask Genie"><Icon name="arrow" /></button></form>
      <div className="homepage-genie-prompts"><span>Try</span>{["A cosy dinner", "Something Jain-friendly", "Help me compare dishes"].map((prompt) => <button type="button" key={prompt} onClick={() => setGenieDraft(prompt)}>{prompt}</button>)}</div>
      <div className="hero-assurance"><span className="assurance-spark">✳</span><span><b>Real menus. Clear choices.</b><br />You review every order before confirming.</span></div>
    </div><div className="home-genie-visual"><div className="hero-photo" /><div className="photo-wash" /><div className="hero-visual-label"><span className="genie-avatar">✳</span><span><b>Good food, with a little more thought.</b><small>Meet Genie, your ordering companion</small></span></div><div className="hero-steps"><div><span>01</span><p><b>Share the craving</b><small>Use your own words</small></p></div><div><span>02</span><p><b>Explore real menus</b><small>Prices and preferences checked</small></p></div><div><span>03</span><p><b>Choose what you love</b><small>Review before checkout</small></p></div></div></div>
    </section>
    <section className="category-section wrap"><div className="section-heading"><div><span className="eyebrow">WHAT SOUNDS GOOD?</span><h2>Follow that <em>feeling.</em></h2></div><Link href="/restaurants" className="text-link">All cuisines <Icon name="arrow" /></Link></div><div className="category-list">{categories.map((category, i) => <Link href={`/restaurants?cuisine=${encodeURIComponent(category)}`} className="category-item" key={category}><span className="category-photo"><Image src={categoryPhotos[i]} alt="" fill sizes="64px" /></span><span>{category}</span><Icon name="arrow" /></Link>)}</div></section>
    <section className="restaurant-section wrap" id="restaurants"><div className="section-heading"><div><span className="eyebrow">HAND-PICKED FOR YOU</span><h2>Local spots, <em>big love.</em></h2></div><Link href="/restaurants" className="text-link">See all restaurants <Icon name="arrow" /></Link></div>{featuredRestaurants.length ? <div className="restaurant-grid">{featuredRestaurants.map((restaurant) => <RestaurantCard key={restaurant.id} restaurant={restaurant} />)}</div> : featuredLoading ? <p className="explore-state">Finding kitchens near you…</p> : <p className="explore-state">{featuredError ? "Featured kitchens are temporarily unavailable." : "No restaurants are listed in this city yet."} <Link href="/restaurants">Explore all restaurants</Link></p>}</section>
    <section className="genie-banner home-genie-process wrap" id="how-it-works"><div className="banner-orbit">✳</div><div className="banner-content"><span className="eyebrow">A BETTER WAY TO DECIDE</span><h2>From “what sounds good?”<br />to your <em>happy plate.</em></h2><p>Genie searches available menu data, applies the preferences you gave it, and waits for your review before placing an order.</p><Link href="/genie" className="button button-dark">Start with Genie <Icon name="arrow" /></Link></div><div className="home-genie-steps"><article><span>01</span><div><b>Ask naturally</b><p>Describe a dish, mood, diet, allergen or price limit.</p></div></article><article><span>02</span><div><b>Compare real options</b><p>See matching menu items, source prices and restaurant details.</p></div></article><article><span>03</span><div><b>Review before checkout</b><p>Genie prepares a preview; you make the final decision.</p></div></article></div></section>
    <section className="home-secondary wrap"><Link href="/groups"><span className="eyebrow">BETTER TOGETHER</span><h2>Bring everyone’s craving to the table.</h2><p>Start a shared group order with individual contributions.</p><b>Plan a group order →</b></Link><Link href="/weather"><span className="eyebrow">PICKS FOR TODAY</span><h2>Let the weather set the mood.</h2><p>Find real menu picks for the day in your city.</p><b>See weather recommendations →</b></Link></section>
    <section className="trust-strip wrap"><div><span className="trust-icon">✳</span><b>Made around you</b><span>Dietary wishes and little preferences, remembered.</span></div><div><span className="trust-icon">♡</span><b>Local is lovely</b><span>Discover the neighbourhood kitchens you’ll love.</span></div><div><span className="trust-icon">↗</span><b>Easy as a craving</b><span>Good food should feel simple, from hello to here.</span></div></section>
  </main><footer className="site-footer wrap"><Link href="/" className="wordmark"><span className="brand-leaf">t</span>twiggy<span className="wordmark-period">.</span></Link><span>Good food finds its way.</span><div><Link href="/restaurants">Explore</Link><Link href="/genie">Genie AI</Link><Link href="/story">Our Story</Link><Link href="/groups">Groups</Link></div><span className="footer-copyright">© Twiggy Genie</span></footer></>;
}
