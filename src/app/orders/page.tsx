"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { SiteHeader } from "@/components/site-header";
import { ensureSessionToken } from "@/lib/client-session";
type Order = { id: string; status: string; total: number; etaMinutes: number; placedAt: string };
export default function OrdersPage() {
  const [orders, setOrders] = useState<Order[]>([]); const [error, setError] = useState("");
  useEffect(() => { void (async () => { const token = await ensureSessionToken(); const response = await fetch("/api/orders", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }); const data = await response.json() as { orders?: Order[]; error?: string }; if (!response.ok) throw new Error(data.error ?? "Could not load orders."); setOrders(data.orders ?? []); })().catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "Could not load orders.")); }, []);
  return <><SiteHeader/><main className="wrap commerce-page"><div className="workspace-intro"><span className="eyebrow">PAST AND PRESENT</span><h1>Your food <em>journey.</em></h1><p>Track a delivery or revisit an order.</p></div>{error && <p className="inline-error" role="alert">{error}</p>}{orders.length ? <div className="order-list">{orders.map((order) => <Link className="commerce-card order-row" href={`/orders/${order.id}`} key={order.id}><div><span className="eyebrow">{new Date(order.placedAt).toLocaleString()}</span><h2>{order.status.replaceAll("_", " ")}</h2><p>Order {order.id}</p></div><div><b>₹{order.total}</b><small>ETA {order.etaMinutes} min</small></div></Link>)}</div> : !error ? <section className="cart-empty"><span>✳</span><h2>Your next good meal starts here.</h2><p>Orders confirmed through Genie and regular browsing appear here.</p><Link href="/restaurants" className="button button-primary">Explore restaurants</Link></section> : null}</main></>;
}
