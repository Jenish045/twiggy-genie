import { OrderDetail } from "@/features/commerce/order-detail";
import { Suspense } from "react";

export default function Page({ params }: PageProps<"/orders/[orderId]">) {
  return <Suspense fallback={<main className="wrap explore-state">Loading your order…</main>}><OrderPageContent params={params} /></Suspense>;
}

async function OrderPageContent({ params }: { params: PageProps<"/orders/[orderId]">["params"] }) {
  const { orderId } = await params;
  return <OrderDetail orderId={orderId} />;
}
