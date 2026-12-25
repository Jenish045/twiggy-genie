"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import Image from "next/image";
import { CitySelector } from "@/components/city-selector";
import { SiteHeader } from "@/components/site-header";
import { Icon } from "@/components/icon";
import { ensureSessionToken, notifyCartChanged } from "@/lib/client-session";
import { dishImage, restaurantImage } from "@/lib/restaurant-catalog";

type Diet = "veg" | "eggetarian" | "nonveg" | "jain";
type Profile = { city: string; diet: Diet; allergens: string[]; defaultBudget?: number | null };
type Cart = { cart: { id: string } | null; restaurant?: { name: string }; items: Array<{ item: { id: string; quantity: number; unitPrice: number }; dish: { name: string } }>; subtotal: number; deliveryFee: number; total: number; etaMinutes: number | null };
type ChatMessage = { role: "user" | "assistant" | "tool"; text: string; capability?: string; data?: unknown };
type Preview = { confirmationId: string; total: number; subtotal: number; deliveryFee: number; etaMinutes: number | null; additionalApprovalRequired: boolean; items: Array<{ name: string; quantity: number; unitPrice: number; total: number }>; restaurant?: { name: string } };
type ToolTrace = { key: string; label: string; status: "running" | "success" | "failed"; summary?: string };
const TOKEN_KEY = "twiggy.genie.token";
const CHAT_KEY = "twiggy.genie.chat.v1";
const PREF_KEY = "twiggy.genie.preferences.v1";
const emptyCart: Cart = { cart: null, items: [], subtotal: 0, deliveryFee: 0, total: 0, etaMinutes: null };

function ToolResultCards({ message }: { message: ChatMessage }) {
  if (!message.data || typeof message.data !== "object") return null;
  const data = message.data as Record<string, unknown>;
  if (message.capability === "discover_food" && Array.isArray(data.restaurants)) return <div className="genie-result-grid">{(data.restaurants as Array<{ id: string; name: string; city: string; cuisine: string; rating: number; isOpen?: boolean; etaMinutes?: number | null; dishes?: Array<{ id: string; name: string; price: number; rating: number; vegType?: string; jainFriendly?: boolean; allergens?: string[]; spiceLevel?: string; prepMinutes?: number }> }>).map((restaurant) => <article className="genie-result-card genie-restaurant-result" key={restaurant.id}><div className="genie-result-photo"><Image src={restaurantImage(restaurant)} alt={`${restaurant.name} food`} fill sizes="(max-width: 760px) 100vw, 360px"/></div><div className="genie-result-topline"><span>{restaurant.cuisine} · {restaurant.city}</span><b>★ {restaurant.rating.toFixed(1)}</b></div><h3>{restaurant.name}</h3><p><span className={restaurant.isOpen ? "open-status" : "closed-status"}>{restaurant.isOpen ? "Open now" : "Closed"}</span>{restaurant.etaMinutes != null ? ` · ${restaurant.etaMinutes} min ETA` : ""}</p>{restaurant.dishes?.map((dish) => <div className="genie-result-dish" key={dish.id}><Image className="genie-result-dish-photo" src={dishImage({ id: dish.id, name: dish.name, restaurantId: restaurant.id, restaurantCuisine: restaurant.cuisine })} alt="" width={64} height={56}/><div className="genie-result-dish-copy"><b>{dish.name}</b><small>{dish.vegType ?? "Menu item"}{dish.jainFriendly ? " · Jain friendly" : ""}{dish.allergens?.length ? ` · Contains ${dish.allergens.join(", ")}` : " · No listed allergens"}{dish.spiceLevel ? ` · ${dish.spiceLevel} spice` : ""}{dish.prepMinutes ? ` · ${dish.prepMinutes} min` : ""}</small></div><strong>₹{dish.price}</strong><QuickAddDish dish={dish} city={restaurant.city} /></div>)}<Link className="genie-result-link" href={`/restaurants/${restaurant.id}`}>Explore full menu <Icon name="arrow" /></Link></article>)}</div>;
  if (message.capability === "weather_recommendations" && Array.isArray(data.recommendations)) return <div className="genie-result-grid">{(data.recommendations as Array<{ dishId: string; dishName: string; restaurantId: string; restaurantName: string; price: number; scoreReason?: string }>).slice(0, 4).map((dish) => <article className="genie-result-card genie-weather-card" key={dish.dishId}><span className="genie-result-kicker">WEATHER PICK · {String(data.city)}</span><h3>{dish.dishName}</h3><p>{dish.restaurantName}{dish.scoreReason ? ` · ${dish.scoreReason}` : ""}</p><strong>₹{dish.price}</strong><Link className="genie-result-link" href={`/restaurants/${dish.restaurantId}`}>See menu <Icon name="arrow" /></Link></article>)}</div>;
  if (message.capability === "group_order") {
    const group = (data.group && typeof data.group === "object" ? data.group : data) as Record<string, unknown>;
    const members = Array.isArray(data.members) ? data.members as Array<{ label?: string; role: string; contribution: number }> : [];
    const items = Array.isArray(data.items) ? data.items as Array<{ id: string; quantity: number; dish?: { name?: string }; item?: { name?: string } }> : [];
    return <article className="genie-result-card genie-group-card"><span className="genie-result-kicker">SHARED ORDER · {String(group.status ?? "ready")}</span><h3>{String(group.name ?? "Your group order")}</h3>{members.map((member, index) => <p key={`${member.label}-${index}`}>{member.label ?? member.role} · ₹{member.contribution}</p>)}{items.map((item) => <p key={item.id}>{item.quantity} × {item.dish?.name ?? item.item?.name ?? "Dish"}</p>)}<Link className="genie-result-link" href={`/groups${typeof group.id === "string" ? `?id=${encodeURIComponent(group.id)}` : typeof group.groupId === "string" ? `?id=${encodeURIComponent(group.groupId)}` : ""}`}>Open group order <Icon name="arrow" /></Link></article>;
  }
  if (["view_cart", "preview_order"].includes(message.capability ?? "") && Array.isArray(data.items)) return <article className="genie-result-card genie-summary-card"><span className="genie-result-kicker">{message.capability === "preview_order" ? "ORDER PREVIEW" : "YOUR BASKET"}</span>{data.items.map((item, index) => { const row = item as { name?: string; dish?: { name?: string }; quantity?: number; unitPrice?: number; total?: number }; return <div className="genie-result-dish" key={index}><b>{row.quantity ?? 1} × {row.name ?? row.dish?.name}</b><strong>₹{row.total ?? row.unitPrice}</strong></div>; })}<div className="genie-result-total"><span>Total</span><strong>₹{String(data.total ?? 0)}</strong></div><Link className="genie-result-link" href={message.capability === "preview_order" ? "/cart" : "/cart"}>Review checkout <Icon name="arrow" /></Link></article>;
  if (["place_order", "track_order", "cancel_order"].includes(message.capability ?? "")) return <article className="genie-result-card genie-order-card"><span className="genie-result-kicker">ORDER STATUS</span><h3>{String(data.status ?? "Order updated")}</h3><p>Reference {String(data.orderId ?? "")}</p><Link className="genie-result-link" href={`/orders/${String(data.orderId ?? "")}`}>Track order <Icon name="arrow" /></Link></article>;
  if (message.capability === "get_menu" && Array.isArray(data.dishes)) return <div className="genie-result-grid">{(data.dishes as Array<{ id: string; name: string; price: number; vegType: string; allergens: string[] }>).slice(0, 8).map((dish) => <article className="genie-result-card" key={dish.id}><span className="genie-result-kicker">{dish.vegType}{dish.allergens.length ? ` · ${dish.allergens.join(", ")}` : ""}</span><h3>{dish.name}</h3><strong>₹{dish.price}</strong></article>)}</div>;
  return null;
}

function QuickAddDish({ dish, city }: { dish: { id: string; name: string }; city: string }) {
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState("");
  async function add() {
    setPending(true); setNotice("");
    try {
      const token = await ensureSessionToken(city);
      const response = await fetch("/api/cart/items", { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ dishId: dish.id, quantity: 1 }) });
      const data = await response.json() as { error?: string };
      if (!response.ok) throw new Error(data.error ?? "Could not add dish.");
      notifyCartChanged(); setNotice("Added");
    } catch (error) { setNotice(error instanceof Error ? error.message : "Could not add dish."); }
    finally { setPending(false); }
  }
  return <span className="genie-quick-add-wrap"><button type="button" className="genie-quick-add" onClick={() => void add()} disabled={pending}>{pending ? "Adding…" : notice === "Added" ? "✓ Added" : "＋ Add"}</button>{notice && notice !== "Added" && <small role="alert">{notice}</small>}</span>;
}

export function GenieWorkspace() {
  const [token, setToken] = useState("");
  const [diet, setDiet] = useState<Diet>("veg");
  const [city, setCity] = useState("Bengaluru");
  const [allergensText, setAllergensText] = useState("");
  const [defaultBudget, setDefaultBudget] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [cart, setCart] = useState<Cart>(emptyCart);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [approveOver2000, setApproveOver2000] = useState(false);
  const [traces, setTraces] = useState<ToolTrace[]>([]);
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");

  const headers = useMemo<Record<string, string>>(() => { const value: Record<string, string> = { "Content-Type": "application/json" }; if (token) value.Authorization = `Bearer ${token}`; return value; }, [token]);
  const refreshCart = useCallback(async (activeToken = token) => {
    if (!activeToken) return;
    const response = await fetch("/api/cart", { headers: { Authorization: `Bearer ${activeToken}` }, cache: "no-store" });
    if (response.ok) { setCart(await response.json() as Cart); notifyCartChanged(); }
  }, [token]);

  useEffect(() => {
    try {
      const savedPrefs = localStorage.getItem(PREF_KEY);
      if (savedPrefs) {
        const parsed = JSON.parse(savedPrefs) as { city?: string; diet?: Diet; allergens?: string[] };
        // Intentional hydration from browser-owned preferences.
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setCity(parsed.city ?? "Bengaluru"); setDiet(parsed.diet ?? "veg"); setAllergensText((parsed.allergens ?? []).join(", "));
      }
      const savedChat = localStorage.getItem(CHAT_KEY);
      if (savedChat) {
        // Conversation history is deliberately persisted in this browser.
        setMessages(JSON.parse(savedChat) as ChatMessage[]);
      }
    } catch { localStorage.removeItem(CHAT_KEY); }
    const stored = localStorage.getItem(TOKEN_KEY);
    if (stored) setToken(stored);
    const incomingDraft = sessionStorage.getItem("twiggy.genie.draft");
    if (incomingDraft) { setDraft(incomingDraft); sessionStorage.removeItem("twiggy.genie.draft"); }
    const syncCity = (event: Event) => setCity((event as CustomEvent<string>).detail);
    window.addEventListener("twiggy:city", syncCity);
    return () => window.removeEventListener("twiggy:city", syncCity);
  }, []);

  useEffect(() => {
    if (!token) return;
    let active = true;
    void (async () => {
      const response = await fetch("/api/profile", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
      if (!response.ok) {
        localStorage.removeItem(TOKEN_KEY); setToken(""); setReady(true); return;
      }
      const data = await response.json() as { profile: Profile };
      if (!active) return;
      setCity(data.profile.city); setDiet(data.profile.diet); setAllergensText(data.profile.allergens.join(", ")); setDefaultBudget(data.profile.defaultBudget == null ? "" : String(data.profile.defaultBudget));
      await refreshCart(token); setReady(true);
    })().catch(() => { if (active) { setReady(true); setError("Could not connect to your food profile. Please try again."); } });
    return () => { active = false; };
  }, [token, refreshCart]);

  useEffect(() => { localStorage.setItem(CHAT_KEY, JSON.stringify(messages.slice(-24))); }, [messages]);

  async function ensureToken() {
    if (token) return token;
    const allergens = allergensText.split(",").map((value) => value.trim().toLowerCase()).filter(Boolean);
    const response = await fetch("/api/eval/token", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ diet, allergens, city }) });
    const data = await response.json() as { token?: string; error?: string };
    if (!response.ok || !data.token) throw new Error(data.error ?? "Could not start your Genie session.");
    localStorage.setItem(TOKEN_KEY, data.token); setToken(data.token); setReady(true);
    return data.token;
  }

  async function savePreferences(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(""); setBusy(true);
    try {
      const activeToken = await ensureToken();
      const allergens = allergensText.split(",").map((value) => value.trim().toLowerCase()).filter(Boolean);
      const response = await fetch("/api/profile", { method: "PATCH", headers: { Authorization: `Bearer ${activeToken}`, "Content-Type": "application/json" }, body: JSON.stringify({ city, diet, allergens, defaultBudget: defaultBudget ? Number(defaultBudget) : null }) });
      const data = await response.json() as { profile?: Profile; error?: string };
      if (!response.ok || !data.profile) throw new Error(data.error ?? "Could not save preferences.");
      localStorage.setItem(PREF_KEY, JSON.stringify({ city, diet, allergens })); localStorage.setItem("twiggy.city", city); window.dispatchEvent(new CustomEvent("twiggy:city", { detail: city })); await refreshCart(activeToken);
    } catch (e) { setError(e instanceof Error ? e.message : "Could not save preferences."); }
    finally { setBusy(false); }
  }

  async function sendMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const text = draft.trim(); if (!text || busy) return;
    setDraft(""); setError(""); setPreview(null); setApproveOver2000(false); setBusy(true); setTraces([]);
    const previous = messages;
    const toolContext: ChatMessage[] = [];
    setMessages([...previous, { role: "user", text }]);
    try {
      const activeToken = await ensureToken();
      const response = await fetch("/api/genie/chat", { method: "POST", headers: { Authorization: `Bearer ${activeToken}`, "Content-Type": "application/json" }, body: JSON.stringify({ message: text, requestId: crypto.randomUUID(), history: previous.slice(-18).map((item) => ({ role: item.role === "assistant" ? "model" : item.role === "tool" ? "tool" : "user", text: item.text })) }) });
      if (!response.ok || !response.body) {
        const data = await response.json().catch(() => ({})) as { error?: string };
        throw new Error(data.error ?? "Genie is unavailable. Please try again.");
      }
      const reader = response.body.getReader(); const decoder = new TextDecoder(); let buffer = ""; let answer = "";
      while (true) {
        const { value, done } = await reader.read(); if (done) break; buffer += decoder.decode(value, { stream: true });
        const records = buffer.split("\n\n"); buffer = records.pop() ?? "";
        for (const record of records) {
          const line = record.split("\n").find((part) => part.startsWith("data: ")); if (!line) continue;
          const item = JSON.parse(line.slice(6)) as { type: string; text?: string; name?: string; status?: ToolTrace["status"]; label?: string; summary?: string; message?: string; data?: unknown };
          if (item.type === "delta" && item.text) { answer += item.text; setMessages([...previous, { role: "user", text }, { role: "assistant", text: answer }]); }
          if (item.type === "tool" && item.name && item.status && item.label) {
            const key = `${item.name}-${Date.now()}-${Math.random()}`;
            setTraces((current) => item.status === "running" ? [...current, { key, label: item.label!, status: "running" }] : current.map((trace) => trace.label === item.label && trace.status === "running" ? { ...trace, status: item.status!, summary: item.summary } : trace));
          }
          if (item.type === "toolContext" && item.name) {
            const rawData = item.data && typeof item.data === "object" ? item.data as Record<string, unknown> : {};
            if (item.name === "group_order" && typeof rawData.groupId === "string" && typeof rawData.invitationToken === "string") sessionStorage.setItem(`twiggy.group.invite.${rawData.groupId}`, rawData.invitationToken);
            const safeData = item.name === "group_order" && "invitationToken" in rawData ? Object.fromEntries(Object.entries(rawData).filter(([key]) => key !== "invitationToken")) : item.data;
            toolContext.push({ role: "tool", text: `${item.name}: ${JSON.stringify(safeData)}`, capability: item.name, data: safeData });
          }
          if (item.type === "error") setError(item.message ?? "Genie is temporarily unavailable.");
        }
      }
      if (answer || toolContext.length) setMessages([...previous, { role: "user", text }, ...(answer ? [{ role: "assistant" as const, text: answer }] : []), ...toolContext]);
      await refreshCart(activeToken);
    } catch (e) { if (toolContext.length) setMessages([...previous, { role: "user", text }, ...toolContext]); setError(e instanceof Error ? e.message : "Genie could not finish that request."); }
    finally { setBusy(false); }
  }

  async function changeQuantity(itemId: string, quantity: number) {
    setError(""); setPreview(null);
    try { const response = await fetch(`/api/cart/items/${itemId}`, { method: "PATCH", headers, body: JSON.stringify({ quantity }) }); const data = await response.json() as Cart & { error?: string }; if (!response.ok) throw new Error(data.error ?? "Cart update failed."); setCart(data); }
    catch (e) { setError(e instanceof Error ? e.message : "Cart update failed."); }
  }

  async function preparePreview() {
    setError(""); setPreview(null); setBusy(true);
    try { const response = await fetch("/api/orders/preview", { method: "POST", headers, body: "{}" }); const data = await response.json() as Preview & { error?: string }; if (!response.ok) throw new Error(data.error ?? "Could not prepare order preview."); setPreview(data); }
    catch (e) { setError(e instanceof Error ? e.message : "Could not prepare order preview."); }
    finally { setBusy(false); }
  }

  async function confirmOrder() {
    if (!preview) return; setError(""); setBusy(true);
    try { const response = await fetch("/api/orders", { method: "POST", headers, body: JSON.stringify({ confirmationId: preview.confirmationId, approveOver2000 }) }); const data = await response.json() as { order?: { id: string }; error?: string }; if (!response.ok) throw new Error(data.error ?? "Order was not placed."); setPreview(null); setCart(emptyCart); setMessages((current) => [...current, { role: "assistant", text: `Your order is confirmed. Order reference ${data.order?.id ?? "created"}.` }]); }
    catch (e) { setError(e instanceof Error ? e.message : "Order was not placed."); }
    finally { setBusy(false); }
  }

  return <><SiteHeader /><main className="workspace-page wrap"><div className="workspace-intro"><span className="eyebrow"><span className="eyebrow-dot" /> YOUR FOOD SIDEKICK</span><h1>Let’s find your <em>happy plate.</em></h1><p>Genie searches Twiggy’s real menus and checks your food preferences before anything reaches your basket.</p></div><div className="workspace-grid genie-live-grid"><section className="conversation-panel"><div className="conversation-heading"><div className="genie-avatar">✳</div><div><h2>Genie</h2><span><i className="online-dot" /> {ready ? "Ready when you are" : "Starting your secure session"}</span></div><span className="genie-live-badge">LIVE AI</span></div><div className="genie-preferences"><form onSubmit={savePreferences}><div className="genie-city-choice"><span>City</span><CitySelector city={city} onChange={setCity} /></div><label>Diet<select value={diet} onChange={(event) => setDiet(event.target.value as Diet)}><option value="veg">Vegetarian</option><option value="eggetarian">Eggetarian</option><option value="nonveg">Non-vegetarian</option><option value="jain">Jain</option></select></label><label className="allergen-pref">Allergens to exclude<input value={allergensText} onChange={(event) => setAllergensText(event.target.value)} placeholder="peanut, dairy" /></label><label>Default budget (₹)<input type="number" min="0" value={defaultBudget} onChange={(event) => setDefaultBudget(event.target.value)} placeholder="No default" /></label><button className="preference-save" disabled={busy}>Save preferences</button></form></div><div className="conversation-body genie-conversation"><div className="message genie-message"><span className="message-avatar">✳</span><div><p>Hi! Tell me what you’re craving, your budget, or any food preferences. I’ll check real menus before I recommend anything.</p><small>Genie · ready</small></div></div>{messages.map((item, index) => item.role === "tool" ? <div className="genie-result-wrap" key={`${index}-tool`}><ToolResultCards message={item} /></div> : <div className={`message ${item.role === "user" ? "user-message" : "genie-message"}`} key={`${index}-${item.role}`}><div>{item.role === "assistant" && <span className="message-avatar">✳</span>}<p>{item.text}</p><small>{item.role === "user" ? "You" : "Genie"}</small></div></div>)}{traces.length > 0 && <div className="tool-traces" aria-live="polite">{traces.map((trace) => <div className={`tool-trace tool-${trace.status}`} key={trace.key}><span>{trace.status === "running" ? <i className="tool-spinner" /> : trace.status === "success" ? "✓" : "!"}</span><b>{trace.label}</b>{trace.summary && <small>{trace.summary}</small>}</div>)}</div>}{busy && <div className="genie-thinking"><span className="tool-spinner" /> Genie is checking the details…</div>}<div className="starter-prompts"><span>Try asking</span><button type="button" onClick={() => setDraft("Find something spicy that suits my preferences.")}>🌶️ Spicy & veggie</button><button type="button" onClick={() => setDraft("Find a Jain-friendly dinner.")}>🌿 Jain & peanut-free</button><button type="button" onClick={() => setDraft("Suggest something comforting to share for two.")}>🍲 Comfort for two</button></div></div><form className="chat-composer" onSubmit={sendMessage}><label className="sr-only" htmlFor="genie-prompt">Describe your craving</label><input id="genie-prompt" value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="Tell Genie what you’re craving…" disabled={busy} /><button type="submit" aria-label="Send message" disabled={busy || !draft.trim()}><Icon name="arrow" /></button></form>{error && <div className="genie-error" role="alert">{error}</div>}<div className="preview-disclaimer">Your order is placed only after you review the preview and press Confirm order.</div></section><aside className="cart-panel genie-cart-panel"><div className="cart-heading"><span><Icon name="bag" /> Your basket</span><span className="cart-count">{cart.items.reduce((sum, row) => sum + row.item.quantity, 0)}</span></div>{cart.items.length === 0 ? <div className="empty-basket"><div className="basket-illustration">♡</div><h3>A little room for yum.</h3><p>Ask Genie for ideas, then add a dish when you’re ready.</p></div> : <><div className="genie-cart-restaurant">{cart.restaurant?.name ?? "Your restaurant"}</div><div className="genie-cart-items">{cart.items.map(({ item, dish }) => <div className="genie-cart-item" key={item.id}><div className="genie-item-info"><b>{dish.name}</b><span>₹{item.unitPrice} each · ₹{item.unitPrice * item.quantity}</span></div><div className="quantity-control"><button type="button" onClick={() => void changeQuantity(item.id, item.quantity - 1)} aria-label={`Decrease ${dish.name}`}>−</button><span>{item.quantity}</span><button type="button" onClick={() => void changeQuantity(item.id, item.quantity + 1)} aria-label={`Increase ${dish.name}`}>+</button><button type="button" className="remove-item" onClick={() => void changeQuantity(item.id, 0)} aria-label={`Remove ${dish.name}`}>×</button></div></div>)}</div><div className="genie-cart-totals"><div><span>Subtotal</span><b>₹{cart.subtotal}</b></div><div><span>Delivery</span><b>{cart.deliveryFee ? `₹${cart.deliveryFee}` : "Free"}</b></div><div className="total-row"><span>Total</span><b>₹{cart.total}</b></div>{cart.etaMinutes !== null && <small>Estimated delivery · {cart.etaMinutes} min</small>}</div>{preview ? <div className="order-preview"><h3>Review your order</h3><p>{preview.restaurant?.name} · {preview.etaMinutes ?? "—"} min</p>{preview.items.map((item, index) => <div key={`${item.name}-${index}`}><span>{item.quantity} × {item.name}</span><b>₹{item.total}</b></div>)}<div className="total-row"><span>Final total</span><b>₹{preview.total}</b></div>{preview.additionalApprovalRequired && <label className="approval-check"><input type="checkbox" checked={approveOver2000} onChange={(event) => setApproveOver2000(event.target.checked)} /> I approve this order above ₹2,000.</label>}<button type="button" className="button button-primary checkout-button" disabled={busy || (preview.additionalApprovalRequired && !approveOver2000)} onClick={() => void confirmOrder()}>Confirm order <Icon name="arrow" /></button><button type="button" className="preview-cancel" onClick={() => setPreview(null)}>Back to basket</button></div> : <button className="button button-primary checkout-button" type="button" disabled={busy || cart.items.length === 0} onClick={() => void preparePreview()}>Review order <Icon name="arrow" /></button>}</> }<div className="cart-reassurance">✳ &nbsp;Preferences checked on every cart change.</div></aside></div></main></>;
}
