import { useState } from "react";
import { Search, SlidersHorizontal } from "lucide-react";
import { cuisines, lowest, Restaurant, type Actions, type Venue, type Venues } from "./discovery";
import { active, anything, DietChips, DishFields, fits, type Choices } from "./filters";
import { moods } from "./moods";
import { Empty } from "./ui";
import type { Filters } from "./use-view";

const quickest = (r: Venue) => Math.min(...r.dishes.map((d) => d.etaMinutes));
const orders: Record<string, (a: Venue, b: Venue) => number> = {
  Default: () => 0,
  "Highest rated": (a, b) => b.rating - a.rating,
  "Fastest delivery": (a, b) => quickest(a) - quickest(b),
  "Lowest price": (a, b) => lowest(a) - lowest(b),
};

export function Explore({
  menus,
  initial,
  city,
  actions,
}: {
  menus: Venues;
  initial: Filters;
  city?: string;
  actions: Actions;
}) {
  const [choices, setChoices] = useState<Choices>({
    ...anything,
    q: initial.q ?? "",
    max: initial.max ?? "",
    minutes: initial.minutes ?? "",
  });
  const [cuisine, setCuisine] = useState<string>(cuisines.find((c) => c === initial.cuisine) ?? "");
  const [mood, setMood] = useState(moods.find((m) => m.id === initial.mood)?.id ?? "");
  const [rating, setRating] = useState("");
  const [openNow, setOpenNow] = useState(true);
  const [sort, setSort] = useState("Default");
  const [expanded, expand] = useState(false);
  const set = (change: Partial<Choices>) => setChoices({ ...choices, ...change });
  const feeling = moods.find((m) => m.id === mood);
  const q = choices.q.toLowerCase().trim();
  const match = (s: string) => s.toLowerCase().includes(q);
  const found = menus
    .filter((r) => (!cuisine || r.cuisine === cuisine) && r.rating >= Number(rating || 0))
    .map((r) => {
      const kitchen = match(r.name + " " + r.cuisine);
      return {
        r,
        dishes: r.dishes.filter(
          (d) => (kitchen || match(d.name)) && fits(d, choices) && (!feeling || feeling.match(d)),
        ),
      };
    })
    .filter(({ dishes }) => dishes.length);
  const results = found
    .filter(({ r }) => !openNow || r.is_open)
    .map(({ r, dishes }) => ({ ...r, dishes, all: r.dishes.length }))
    .sort(orders[sort]);
  const closed = found.length - results.length;
  const count = active(choices) + [cuisine, mood, rating].filter(Boolean).length;
  function reset() {
    setChoices(anything);
    setCuisine("");
    setMood("");
    setRating("");
    setOpenNow(true);
  }
  return (
    <div className="wrap page">
      <div className="pageHead">
        <div>
          <h1>Kitchens in {city ?? "your city"}</h1>
          <p>Filter by diet, delivery time, price or cuisine.</p>
        </div>
        <label className="searchBox">
          <Search />
          <input
            type="search"
            aria-label="Search restaurants, cuisines and dishes"
            placeholder="Kitchen, cuisine or dish…"
            value={choices.q}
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
              <DietChips choices={choices} set={set} />
            </div>
            <DishFields choices={choices} set={set} />
            <div className="field">
              <h3>Rating and status</h3>
              <select aria-label="Min rating" value={rating} onChange={(e) => setRating(e.target.value)}>
                <option value="">Any rating</option>
                {["3.5", "4", "4.5"].map((n) => (
                  <option key={n} value={n}>
                    Rated {n}+
                  </option>
                ))}
              </select>
              <label className="check">
                <input type="checkbox" checked={openNow} onChange={(e) => setOpenNow(e.target.checked)} />
                Open now
              </label>
            </div>
            <div className="field">
              <h3>Cuisine</h3>
              <select aria-label="Cuisine" value={cuisine} onChange={(e) => setCuisine(e.target.value)}>
                <option value="">All cuisines</option>
                {cuisines.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
              <select aria-label="Mood" value={mood} onChange={(e) => setMood(e.target.value)}>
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
                {closed > 0 && <button onClick={() => setOpenNow(false)}>Show closed kitchens</button>}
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
