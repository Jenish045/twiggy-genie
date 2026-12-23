import Link from "next/link";
import { type Restaurant, foodPhotos } from "@/lib/restaurant-catalog";
import { Icon } from "@/components/icon";

export function RestaurantCard({ restaurant, index = 0 }: { restaurant: Restaurant; index?: number }) {
  return (
    <Link href={`/restaurants#${restaurant.id}`} className="restaurant-card">
      <div className="restaurant-image" style={{ backgroundImage: `url('${foodPhotos[index % foodPhotos.length]}')` }}>
        <span className="photo-tag">{restaurant.cuisine}</span><span className="save-mark" aria-label="Save restaurant">♡</span>
      </div>
      <div className="restaurant-info"><div className="restaurant-title-row"><h3>{restaurant.name}</h3><span className="rating">★ {restaurant.rating.toFixed(1)}</span></div>
        <p>{restaurant.cuisine} <span>·</span> {"₹".repeat(restaurant.price_band)}</p>
        <div className="restaurant-meta"><span><Icon name="clock" /> 25–35 min</span><span className={restaurant.is_open ? "open-status" : "closed-status"}>{restaurant.is_open ? "Open now" : "Closed"}</span></div>
      </div>
    </Link>
  );
}
