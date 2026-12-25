"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "@/components/icon";
import { supportedCities } from "@/lib/restaurant-catalog";

export function CitySelector({ city, onChange, disabled = false }: { city: string; onChange: (city: string) => void; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const options = useMemo(() => supportedCities.filter((name) => name.toLowerCase().includes(query.trim().toLowerCase())), [query]);
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") { setOpen(false); trigger.current?.focus(); } };
    document.addEventListener("pointerdown", outside); document.addEventListener("keydown", escape);
    return () => { document.removeEventListener("pointerdown", outside); document.removeEventListener("keydown", escape); };
  }, [open]);
  function choose(value: string) { onChange(value); setOpen(false); setQuery(""); trigger.current?.focus(); }
  return <div className={`city-picker${open ? " is-open" : ""}`} ref={root}>
    <button ref={trigger} className="location-pill city-picker-trigger" type="button" disabled={disabled} aria-label={`Choose city, currently ${city}`} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
      <Icon name="pin" /><span className="city-picker-copy"><small>DELIVERING TO</small><b>{city}</b></span><span className="city-picker-caret" aria-hidden="true">⌄</span>
    </button>
    {open && <section className="city-picker-popover" role="dialog" aria-label="Choose your city">
      <div className="city-picker-heading"><div><span className="eyebrow">YOUR NEIGHBOURHOOD</span><h2>Choose a city</h2></div><button type="button" className="city-picker-close" aria-label="Close city picker" onClick={() => setOpen(false)}>×</button></div>
      <label className="city-picker-search"><Icon name="search"/><span className="sr-only">Search cities</span><input autoFocus value={query} onChange={(event) => { setQuery(event.target.value); setActive(0); }} onKeyDown={(event) => { if ((event.key === "ArrowDown" || event.key === "Enter") && options.length) { event.preventDefault(); root.current?.querySelectorAll<HTMLButtonElement>(".city-picker-options button")[active]?.focus(); } }} placeholder="Search the six cities" /></label>
      <div className="city-picker-options" role="listbox" aria-label="Available cities">{options.length ? options.map((name, index) => <button key={name} type="button" role="option" aria-posinset={index + 1} aria-setsize={options.length} aria-selected={name === city} data-active={active === index} className={name === city ? "is-selected" : ""} onMouseEnter={() => setActive(index)} onKeyDown={(event) => { if (event.key === "ArrowDown" || event.key === "ArrowUp") { event.preventDefault(); const next = (index + (event.key === "ArrowDown" ? 1 : options.length - 1)) % options.length; setActive(next); root.current?.querySelectorAll<HTMLButtonElement>(".city-picker-options button")[next]?.focus(); } if (event.key === "Enter") choose(name); }} onClick={() => choose(name)}><span className="city-option-pin"><Icon name="pin" /></span><span><b>{name}</b><small>Explore restaurants and menus</small></span>{name === city && <span className="city-option-check" aria-label="Selected">✓</span>}</button>) : <p className="city-picker-empty">No matching city. Try Bengaluru, Mumbai, Delhi, Hyderabad, Chennai or Pune.</p>}</div>
      <p className="city-picker-footnote">Six cities · one good thing after another</p>
    </section>}
  </div>;
}
