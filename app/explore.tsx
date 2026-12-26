import { useState } from "react";
import { Search as Glass, SlidersHorizontal } from "lucide-react";
import { cuisines, lowest, Restaurant, type Actions, type Venue, type Venues } from "./discovery";
import { active, DietChips, DishFields } from "./filters";
import { moods } from "./moods";
import { find, type Search } from "./search";
import { Empty } from "./ui";

const quickest = (r: Venue) => Math.min(...r.dishes.map((d) => d.etaMinutes));
const orders: Record<string, (a: Venue, b: Venue) => number> = {
  Default: () => 0,
  "Highest rated": (a, b) => b.rating - a.rating,
  "Fastest delivery": (a, b) => quickest(a) - quickest(b),
  "Lowest price": (a, b) => lowest(a) - lowest(b),
};

export function Explore({
  menus,
  search,
  set,
  reset,
  city,
  actions,
}: {
  menus: Venues;
  search: Search;
  set: (change: Partial<Search>) => void;
  reset: () => void;
  city?: string;
  actions: Actions;
}) {
  const [sort, setSort] = useState("Default");
  const [expanded, expand] = useState(false);
  const { cuisine, mood, rating, openNow } = search;
  const { results: found, closed } = find(menus, search);
  const results = found.map(({ r, dishes }) => ({ ...r, dishes, all: r.dishes.length })).sort(orders[sort]);
  const count = active(search) + [cuisine, mood, rating].filter(Boolean).length;
  return (
    <div className="wrap page">
      <div className="pageHead">
        <div>
          <h1>Kitchens in {city ?? "your city"}</h1>
          <p>Filter by diet, delivery time, price or cuisine.</p>
        </div>
        <label className="searchBox">
          <Glass />
          <input
            type="search"
            aria-label="Search restaurants, cuisines and dishes"
            placeholder="Kitchen, cuisine or dish…"
            value={search.q}
            onChange={(e) => set({ q: e.target.value })}
          />
        </label>
      </div>
      <div className="split listing">
        <aside className={"card filterPanel" + (expanded ? " expanded" : "")} aria-label="Filters">
          <div className="row">
            <h2>Filters{count > 0 && " (" + count + ")"}</h2>
            <button className="link" onClick={reset}>
              Reset
            </button>
          </div>
          <div className="fields">
            <div className="field">
              <h3>Dietary preference</h3>
              <DietChips choices={search} set={set} />
            </div>
            <DishFields choices={search} set={set} />
            <div className="field">
              <h3>Rating and status</h3>
              <select aria-label="Min rating" value={rating} onChange={(e) => set({ rating: e.target.value })}>
                <option value="">Any rating</option>
                {["3.5", "4", "4.5"].map((n) => (
                  <option key={n} value={n}>
                    Rated {n}+
                  </option>
                ))}
              </select>
              <label className="check">
                <input type="checkbox" checked={openNow} onChange={(e) => set({ openNow: e.target.checked })} />
                Open now
              </label>
            </div>
            <div className="field">
              <h3>Cuisine</h3>
              <select aria-label="Cuisine" value={cuisine} onChange={(e) => set({ cuisine: e.target.value })}>
                <option value="">All cuisines</option>
                {cuisines.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
              <select aria-label="Mood" value={mood} onChange={(e) => set({ mood: e.target.value })}>
                <option value="">Any mood</option>
                {moods.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </aside>
        <section>
          <div className="row toolbar">
            <p role="status">
              Showing {results.length} {results.length === 1 ? "kitchen" : "kitchens"}
              {closed > 0 && " • " + closed + " closed hidden"}
            </p>
            <button className="outline filterToggle" aria-expanded={expanded} onClick={() => expand(!expanded)}>
              <SlidersHorizontal />
              Filters{count > 0 && " (" + count + ")"}
            </button>
            <label className="sort">
              Sort
              <select value={sort} onChange={(e) => setSort(e.target.value)}>
                {Object.keys(orders).map((name) => (
                  <option key={name}>{name}</option>
                ))}
              </select>
            </label>
          </div>
          {results.length ? (
            <div className="grid two">
              {results.map((r, i) => (
                <Restaurant
                  key={r.id}
                  r={r}
                  eager={i < 4}
                  actions={actions}
                  note={
                    r.dishes.length < r.all ? r.dishes.length + " of " + r.all + " dishes match" : undefined
                  }
                />
              ))}
            </div>
          ) : (
            <Empty title="No kitchens match">
              <p>{closed ? "Matching kitchens are closed right now." : "Try fewer filters or another search."}</p>
              <div className="inline">
                {closed > 0 && <button onClick={() => set({ openNow: false })}>Show closed kitchens</button>}
                <button className="outline" onClick={reset}>
                  Reset filters
                </button>
              </div>
            </Empty>
          )}
          <p className="note">Photos illustrate cuisines. Prices and times reflect matching dishes.</p>
        </section>
      </div>
    </div>
  );
}
