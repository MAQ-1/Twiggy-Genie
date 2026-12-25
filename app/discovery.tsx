import Image from "next/image";
import { useRef, useState } from "react";
import { Icon } from "./ui";
import type { Discovery } from "./page";

export type Venues = NonNullable<Discovery>["venues"];
const photos: Record<string, number> = {
  Biryani: 8, "South Indian": 5, Chinese: 2, "North Indian": 1,
  Desserts: 11, Healthy: 3, "Street Food": 6, Seafood: 7,
};

function Photo({ cuisine }: { cuisine: string }) {
  return <Image src={"/food/" + photos[cuisine] + ".webp"} alt="" width={700} height={520} unoptimized />;
}

export function Inspiration({ ask }: { ask: (text: string) => void }) {
  const strip = useRef<HTMLDivElement>(null);
  function move(direction: number) {
    const list = strip.current!;
    list.scrollBy({ left: direction * (list.children[1].getBoundingClientRect().left - list.children[0].getBoundingClientRect().left) * 2 });
  }
  return <section className="inspiration">
    <div className="row">
      <h2>Explore by cuisine</h2>
      <div className="actions">
        <button className="outline" onClick={()=>move(-1)} aria-label="Previous cuisines"><Icon name="back"/></button>
        <button className="outline" onClick={()=>move(1)} aria-label="More cuisines"><Icon name="arrow"/></button>
      </div>
    </div>
    <div ref={strip} className="strip">
      {Object.keys(photos).map(cuisine => <button className="tile" key={cuisine} onClick={()=>ask("Suggest something " + (cuisine === "Healthy" ? "healthy" : "from " + cuisine + " menus"))}>
        <span><Photo cuisine={cuisine}/></span>
        <span className="row">{cuisine}<Icon name="arrow"/></span>
      </button>)}
    </div>
  </section>;
}

export function Menus({ menus, ask, retry }: { menus?: Venues; ask: (text: string) => void; retry: () => void }) {
  const [filter, setFilter] = useState("");
  const matches = (name: string) => name.toLowerCase().includes(filter.trim().toLowerCase());
  if (!menus) return <><p>Waiting for menus…</p><button onClick={retry}>Reload menus</button></>;
  const results = menus.filter(r => matches(r.name + " " + r.cuisine) || r.dishes.some(d => matches(d.name)));
  return <>
    <label>Search open menus<input name="filter" type="search" autoComplete="off" placeholder="Restaurant, cuisine or dish…" value={filter} onChange={e=>setFilter(e.target.value)}/></label>
    <p>Filtered by your restrictions. Prices and times are for one dish. Photos illustrate cuisines.</p>
    {!results.length && <p>No matching dishes. Try another search or check your preferences.</p>}
    {results.map(r => <details key={r.id}>
      <summary><span className="venue"><Photo cuisine={r.cuisine}/><span>{r.name}<small>{r.cuisine} · {r.rating}/5</small></span></span></summary>
      {r.dishes.map(d => <div key={d.id} className="dish">
        <div className="row"><strong>{d.name}</strong><b>₹{d.price}</b></div>
        <small>{d.veg_type} · Spice {d.spice_level}/5 · {d.etaMinutes} min</small>
        <small>Listed allergens — {d.allergens.join(", ") || "None"}</small>
        <button className="link" onClick={()=>ask("Suggest " + d.name + " from " + r.name)}>Ask Genie about this dish <Icon name="arrow"/></button>
      </div>)}
    </details>)}
  </>;
}
