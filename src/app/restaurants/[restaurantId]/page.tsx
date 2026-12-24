import { RestaurantDetail } from "@/features/restaurants/restaurant-detail";
import { Suspense } from "react";

export default function RestaurantPage({ params }: PageProps<"/restaurants/[restaurantId]">) {
  return <Suspense fallback={<main className="wrap explore-state">Opening the restaurant…</main>}><RestaurantPageContent params={params} /></Suspense>;
}

async function RestaurantPageContent({ params }: { params: PageProps<"/restaurants/[restaurantId]">["params"] }) {
  const { restaurantId } = await params;
  return <RestaurantDetail restaurantId={restaurantId} />;
}
