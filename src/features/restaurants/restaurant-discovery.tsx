"use client";

import { useState } from "react";
import Link from "next/link";
import { SiteHeader } from "@/components/site-header";
import { RestaurantCard } from "@/components/restaurant-card";
import { Icon } from "@/components/icon";
import { featuredRestaurants } from "@/lib/restaurant-catalog";

const choices = ["All", "North Indian", "South Indian", "Biryani", "Chinese", "Healthy", "Street Food"];

export function RestaurantDiscovery() {
  const [cuisine, setCuisine] = useState("All");
  const shown = cuisine === "All" ? featuredRestaurants : featuredRestaurants.filter((item) => item.cuisine === cuisine);
  return <><SiteHeader /><main className="discovery-page wrap"><div className="discovery-head"><div><span className="eyebrow">A GOOD PLACE TO START</span><h1>Something <em>delicious</em><br />is close by.</h1><p>Explore neighbourhood favourites and follow whatever sounds good.</p></div><Link href="/genie" className="genie-search"><Icon name="spark" /><span>Tell Genie what you’re craving…</span><Icon name="arrow" /></Link></div><div className="discovery-filter-row"><div className="filter-chips">{choices.map((choice) => <button key={choice} className={`filter-chip ${cuisine === choice ? "selected" : ""}`} onClick={() => setCuisine(choice)}>{choice}</button>)}</div><span className="results-note"><b>{shown.length}</b> local favourites</span></div>{shown.length ? <div className="restaurant-grid discovery-grid">{shown.map((restaurant, index) => <RestaurantCard key={restaurant.id} restaurant={restaurant} index={index} />)}</div> : <div className="no-results"><span>✳</span><h2>We’re still getting to know this corner.</h2><p>Try another cuisine, or ask Genie to help you explore.</p><Link href="/genie" className="button button-primary">Ask Genie <Icon name="arrow" /></Link></div>}<p className="data-note">Restaurant cards use supplied dataset records. Photos are illustrative; ordering and availability checks are not connected yet.</p></main></>;
}
