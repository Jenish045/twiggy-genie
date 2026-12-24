"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { SiteHeader } from "@/components/site-header";
import { Icon } from "@/components/icon";
import { ensureSessionToken } from "@/lib/client-session";
import type { Restaurant } from "@/lib/restaurant-catalog";

type MenuDish = { id: string; name: string; price: number };
type ListedGroup = { id: string; status: string; restaurantId: string; createdAt: string; hostedByYou: boolean };
type Group = { group: { id: string; status: string; restaurantId: string }; restaurant?: { id: string; name: string } | null; order?: { id: string; status: string; total: number; etaMinutes: number } | null; members: Array<{ label?: string; role: string; contribution: number; isYou: boolean }>; items: Array<{ id: string; dishId: string; quantity: number; unitPrice: number; dish: { name: string }; mine: boolean; ownerLabel?: string }>; myRole: string; total: number };
type GroupPreview = { confirmationId: string; total: number; items: Array<{ name: string; quantity: number; total: number }>; additionalApprovalRequired: boolean; contributions: Array<{ participant?: string; total: number }> };
type ApiError = { error?: string };
function invitationToken(value: string) {
  try { return new URL(value).searchParams.get("invite") ?? value.trim(); }
  catch { return value.trim(); }
}

export default function GroupsPage() {
  const router = useRouter();
  const [token, setToken] = useState("");
  const [restaurantId, setRestaurantId] = useState("");
  const [city, setCity] = useState("Bengaluru");
  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [menu, setMenu] = useState<MenuDish[]>([]);
  const [invite, setInvite] = useState("");
  const [inviteUrl, setInviteUrl] = useState("");
  const [groupId, setGroupId] = useState("");
  const [group, setGroup] = useState<Group | null>(null);
  const [groups, setGroups] = useState<ListedGroup[]>([]);
  const [dishId, setDishId] = useState("");
  const [error, setError] = useState("");
  const [preview, setPreview] = useState<GroupPreview | null>(null);
  const [approve, setApprove] = useState(false);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const current = localStorage.getItem("twiggy.genie.token") ?? "";
    // One-time hydration from browser-owned session and URL state.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setToken(current);
    const url = new URL(window.location.href);
    setInvite(url.searchParams.get("invite") ?? "");
    const currentGroup = url.searchParams.get("id") ?? ""; setGroupId(currentGroup); const inviteToken = currentGroup ? sessionStorage.getItem(`twiggy.group.invite.${currentGroup}`) : null; if (inviteToken) setInviteUrl(`${window.location.origin}/groups?invite=${encodeURIComponent(inviteToken)}`);
  }, []);

  useEffect(() => {
    const city = localStorage.getItem("twiggy.city") ?? "Bengaluru";
    // Hydrate the shared city before loading available group restaurants.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCity(city);
    void fetch(`/api/restaurants?city=${encodeURIComponent(city)}&open=true`, { cache: "no-store" })
      .then((response) => response.json())
      .then((data: { restaurants?: Restaurant[] }) => {
        const available = data.restaurants ?? [];
        setRestaurants(available);
      })
      .catch(() => setError("Could not load restaurants. Please retry shortly."));
  }, []);

  useEffect(() => {
    const sync = (event: Event) => {
      const nextCity = (event as CustomEvent<string>).detail;
      if (!nextCity || nextCity === city) return;
      setCity(nextCity);
      setRestaurantId("");
      setRestaurants([]);
      void fetch(`/api/restaurants?city=${encodeURIComponent(nextCity)}&open=true`, { cache: "no-store" })
        .then((response) => response.json())
        .then((data: { restaurants?: Restaurant[] }) => setRestaurants(data.restaurants ?? []))
        .catch(() => setError("Could not load restaurants for the selected city. Please retry shortly."));
    };
    window.addEventListener("twiggy:city", sync);
    return () => window.removeEventListener("twiggy:city", sync);
  }, [city]);

  const menuRestaurantId = group?.group.restaurantId || restaurantId;
  useEffect(() => {
    if (!menuRestaurantId) return;
    void fetch(`/api/restaurants/${menuRestaurantId}/menu`, { cache: "no-store" })
      .then((response) => response.json())
      .then((data: { dishes?: MenuDish[] }) => {
        const dishes = data.dishes ?? [];
        setMenu(dishes);
        setDishId(dishes[0]?.id ?? "");
      })
      .catch(() => setMenu([]));
  }, [menuRestaurantId]);

  useEffect(() => {
    if (!token) return;
    void fetch("/api/groups", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("Could not load your group orders.");
        const data = await response.json() as { groups: ListedGroup[] };
        setGroups(data.groups);
      })
      .catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "Could not load group orders."));
  }, [token]);

  const refresh = useCallback(async (id = groupId, activeToken = token) => {
    if (!id || !activeToken) return;
    const response = await fetch(`/api/groups/${id}`, { headers: { Authorization: `Bearer ${activeToken}` }, cache: "no-store" });
    const data = await response.json() as Group & ApiError;
    if (!response.ok) throw new Error(data.error ?? "Could not load group");
    setGroup(data);
  }, [token, groupId]);

  useEffect(() => {
    if (!token || !groupId) return;
    // This effect subscribes to the authenticated group resource and its polling updates.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refresh().catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "Could not load group."));
    const timer = window.setInterval(() => void refresh().catch(() => {}), 5000);
    return () => window.clearInterval(timer);
  }, [token, groupId, refresh]);

  async function post(path: string, body: unknown, activeToken = token) {
    const response = await fetch(path, { method: "POST", headers: { Authorization: `Bearer ${activeToken}`, "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const data = await response.json() as ApiError & Partial<Group> & { groupId?: string; invitationToken?: string };
    if (!response.ok) throw new Error(data.error ?? "Group request failed");
    return data;
  }

  async function create() {
    if (!restaurantId || !restaurants.some((restaurant) => restaurant.id === restaurantId && restaurant.is_open)) {
      setError("Choose an open restaurant in the selected city before starting the group.");
      return;
    }
    setBusy(true); setError("");
    try {
      const activeToken = token || await ensureSessionToken(city);
      setToken(activeToken);
      const data = await post("/api/groups", { restaurantId }, activeToken);
      if (!data.groupId || !data.invitationToken) throw new Error("The group was created but its invitation could not be prepared. Refresh your active groups.");
      setGroupId(data.groupId);
      sessionStorage.setItem(`twiggy.group.invite.${data.groupId}`, data.invitationToken);
      setInviteUrl(`${window.location.origin}/groups?invite=${encodeURIComponent(data.invitationToken)}`);
      router.replace(`/groups?id=${encodeURIComponent(data.groupId)}`);
      await refresh(data.groupId, activeToken);
      setGroups((current) => [{ id: data.groupId!, restaurantId, status: "open", createdAt: new Date().toISOString(), hostedByYou: true }, ...current]);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not create the group order."); }
    finally { setBusy(false); }
  }

  async function join() {
    setBusy(true); setError("");
    try {
      const activeToken = token || await ensureSessionToken(localStorage.getItem("twiggy.city") ?? "Bengaluru");
      setToken(activeToken);
      const data = await post("/api/groups/join", { invitationToken: invitationToken(invite) }, activeToken);
      const joined = data as unknown as Group;
      if (!joined.group?.id) throw new Error("The invitation did not return a group.");
      setGroup(joined); setGroupId(joined.group.id); setInvite("");
      router.replace(`/groups?id=${encodeURIComponent(joined.group.id)}`);
      setGroups((current) => [{ id: joined.group.id, restaurantId: joined.restaurant?.id ?? "", status: joined.group.status, createdAt: new Date().toISOString(), hostedByYou: false }, ...current.filter((item) => item.id !== joined.group.id)]);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not join this group."); }
    finally { setBusy(false); }
  }

  async function groupAction(body: unknown) {
    setBusy(true); setError("");
    try { await post(`/api/groups/${groupId}`, body); await refresh(groupId); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Could not update the group."); }
    finally { setBusy(false); }
  }

  async function checkout(action: "preview" | "confirm") {
    setBusy(true); setError("");
    try {
      const body = action === "preview" ? { action } : { action, confirmationId: preview?.confirmationId, approveOver2000: approve };
      const data = await post(`/api/groups/${groupId}`, body);
      if (action === "preview") setPreview(data as unknown as GroupPreview);
      else { setPreview(null); await refresh(groupId); }
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not complete group checkout."); }
    finally { setBusy(false); }
  }

  async function copyInvite() {
    try { await navigator.clipboard.writeText(inviteUrl); setCopied(true); window.setTimeout(() => setCopied(false), 2200); }
    catch { setError("Could not copy the invitation. Select and copy the link instead."); }
  }

  return <><SiteHeader/><main className="groups-page wrap">
    <header className="groups-hero"><span className="eyebrow">BETTER TOGETHER</span><h1>Good food is <em>better shared.</em></h1><p>Start a shared order, invite friends and let everyone add their own picks.</p><div className="groups-hero-actions"><a className="button button-primary" href="#start-group">Start a group order <Icon name="arrow"/></a><a className="button button-quiet" href="#join-group">Join with an invite</a></div></header>

    <div className="groups-dashboard-grid">
      <section className="group-start-card" id="start-group"><div className="group-card-icon">✳</div><span className="eyebrow">HOST A TABLE</span><h2>Start a group order</h2><p>Choose an open restaurant in {city}. You’ll become the host and get a private invitation link for your friends.</p><label>Restaurant<select value={restaurantId} onChange={(event) => setRestaurantId(event.target.value)} disabled={!restaurants.length}><option value="">Choose a restaurant</option>{restaurants.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.cuisine} · ★ {item.rating.toFixed(1)}</option>)}</select></label><button className="button button-primary" type="button" onClick={() => void create()} disabled={busy || !restaurantId || !restaurants.some((item) => item.id === restaurantId && item.is_open)}>{busy ? "Starting…" : "Start group order"}<Icon name="arrow"/></button></section>
      <section className="group-join-card" id="join-group"><div className="group-card-icon">↗</div><span className="eyebrow">JOIN YOUR PEOPLE</span><h2>Have an invite?</h2><p>Open the invitation link or paste its token here to join the shared restaurant order.</p><label>Invitation link or code<input value={invite} onChange={(event) => setInvite(event.target.value)} placeholder="Paste your group invitation" autoComplete="off" /></label><button className="button button-dark" type="button" onClick={() => void join()} disabled={busy || invitationToken(invite).length < 40}>{busy ? "Joining…" : "Join group"}<Icon name="arrow"/></button></section>
    </div>

    {error && <p className="group-error" role="alert">{error}</p>}
    {inviteUrl && <section className="group-invite-share"><div><span className="eyebrow">YOUR INVITATION</span><h2>Bring everyone in</h2><p>This secure link expires in 24 hours. Share it only with people you want in this order.</p><code>{inviteUrl}</code></div><button className="button button-primary" type="button" onClick={() => void copyInvite()}>{copied ? "Copied" : "Copy invite link"}<Icon name={copied ? "check" : "arrow"}/></button></section>}

    {token && <section className="groups-active"><div className="section-heading"><div><span className="eyebrow">YOUR SHARED TABLES</span><h2>Active group orders</h2></div></div>{groups.length ? <div className="group-list">{groups.map((item) => <Link className="group-list-card" key={item.id} href={`/groups?id=${encodeURIComponent(item.id)}`}><span className="group-list-icon">✳</span><span><b>{item.hostedByYou ? "You’re hosting" : "You’ve joined"}</b><small>{item.status} · {restaurants.find((restaurant) => restaurant.id === item.restaurantId)?.name ?? item.restaurantId} · {new Date(item.createdAt).toLocaleDateString()}</small></span><b aria-hidden="true">→</b></Link>)}</div> : <p className="group-list-empty">Your active orders will appear here after you start or join a group.</p>}</section>}

    {group && <section className="group-workspace"><header className="group-workspace-head"><div><span className="eyebrow">{group.myRole === "host" ? "YOU’RE THE HOST" : "YOU’RE A PARTICIPANT"}</span><h2>{group.restaurant?.name ?? "Group order"}</h2><p>{group.members.length} participants · shared total ₹{group.total}</p></div><span className={`group-status status-${group.group.status}`}>{group.group.status.replaceAll("_", " ")}</span></header>
      {group.order && <div className="group-confirmed"><b>Order {group.order.id}</b><span>{group.order.status} · estimated {group.order.etaMinutes} min · ₹{group.order.total}</span></div>}
      {inviteUrl && <p className="group-note">You’re hosting this group. Copy the invitation above to bring friends in.</p>}
      <div className="group-workspace-grid"><section className="group-members"><h3>People & contributions</h3>{group.members.map((member, index) => <article className="group-member" key={`${member.label}-${index}`}><span className="member-avatar">{(member.label ?? "G").slice(0, 1).toUpperCase()}</span><span><b>{member.isYou ? `${member.label ?? "You"} (you)` : member.label ?? "Guest"}</b><small>{member.role === "host" ? "Host" : "Participant"}</small></span><strong>₹{member.contribution}</strong></article>)}</section>
      <section className="group-basket"><div className="group-basket-head"><h3>Shared basket</h3><b>₹{group.total}</b></div>{group.items.length ? group.items.map((item) => <article className="group-basket-item" key={item.id}><div><b>{item.quantity} × {item.dish.name}</b><small>{item.ownerLabel ?? "Participant"} · ₹{item.unitPrice} each</small></div><strong>₹{item.quantity * item.unitPrice}</strong>{item.mine && group.group.status === "open" && <button type="button" aria-label={`Remove ${item.dish.name}`} onClick={() => void groupAction({ action: "change", itemId: item.id, quantity: 0 })} disabled={busy}>×</button>}</article>) : <p>No dishes yet. Add your first contribution below.</p>}
      {group.group.status === "open" && <div className="group-add-dish"><label>Your contribution<select value={dishId} onChange={(event) => setDishId(event.target.value)}>{menu.map((dish) => <option key={dish.id} value={dish.id}>{dish.name} · ₹{dish.price}</option>)}</select></label><button className="button button-primary" type="button" onClick={() => void groupAction({ action: "add", dishId, quantity: 1 })} disabled={busy || !dishId}>Add dish <Icon name="plus"/></button></div>}</section></div>
      {group.myRole === "host" && group.group.status !== "ordered" && <div className="group-host-actions"><p>{group.group.status === "open" ? "When everyone has added their dishes, lock the group to review the combined order." : group.group.status === "locked" ? "The basket is locked. Review the combined order before confirming checkout." : "The group is complete."}</p>{group.group.status === "open" && <button type="button" className="button button-dark" onClick={() => void groupAction({ action: "lock", locked: true })} disabled={busy}>Lock contributions</button>}{group.group.status === "locked" && <><button type="button" className="button button-quiet" onClick={() => void groupAction({ action: "lock", locked: false })} disabled={busy}>Reopen group</button>{!preview && <button type="button" className="button button-primary" onClick={() => void checkout("preview")} disabled={busy}>Review combined order <Icon name="arrow"/></button>}</>}</div>}
      {preview && <section className="group-preview"><span className="eyebrow">CHECKOUT PREVIEW</span><h3>Review the combined order · ₹{preview.total}</h3>{preview.items.map((item, index) => <p key={`${item.name}-${index}`}>{item.quantity} × {item.name}<b>₹{item.total}</b></p>)}<h4>Participant totals</h4>{preview.contributions.map((item, index) => <p key={`${item.participant}-${index}`}>{item.participant ?? "Participant"}<b>₹{item.total}</b></p>)}{preview.additionalApprovalRequired && <label className="group-approval"><input type="checkbox" checked={approve} onChange={(event) => setApprove(event.target.checked)}/> I explicitly approve the total above ₹2,000.</label>}<div className="group-preview-actions"><button type="button" className="button button-quiet" onClick={() => { setPreview(null); setApprove(false); }}>Back to group</button><button type="button" className="button button-primary" disabled={busy || (preview.additionalApprovalRequired && !approve)} onClick={() => void checkout("confirm")}>Confirm group order <Icon name="arrow"/></button></div></section>}
      <p className="group-refresh-note">Group updates refresh automatically every five seconds.</p>
    </section>}
  </main></>;
}
