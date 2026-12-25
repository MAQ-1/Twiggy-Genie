import Image from "next/image";
import { useState } from "react";
import { ArrowRight, ChevronLeft, Clock3, Star, Plus, Minus, Trash2, SlidersHorizontal } from "lucide-react";
import type { Discovery } from "./page";
import type { z } from "zod";
import type { cart } from "../server/mcp";
export type Cart = z.infer<typeof cart>;
export type Venues = NonNullable<Discovery>["venues"];
type Venue = Venues[number];
type Dish = Venue["dishes"][number];
export type Actions = {
  cart?: Cart;
  locked: boolean;
  change: (id: string, n: number) => void;
  menu: (id: string) => void;
  ask: (text: string, dish?: string) => void;
};
const photos: Record<string, number> = {
  Biryani: 8,
  "South Indian": 5,
  Chinese: 2,
  "North Indian": 1,
  Desserts: 11,
  Healthy: 3,
  "Street Food": 6,
  Seafood: 7,
};
export const cuisines = Object.keys(photos);
export function Photo({ cuisine, sizes = "54px" }: { cuisine: string; sizes?: string }) {
  return <Image src={"/food/" + photos[cuisine] + ".webp"} alt="" width={700} height={520} sizes={sizes} />;
}
export function Cuisines({ browse }: { browse: (s: string) => void }) {
  return (
    <section>
      <div className="row">
        <h2>Explore by cuisine</h2>
        <button className="link" onClick={() => browse("")}>
          View all <ArrowRight />
        </button>
      </div>
      <div className="strip">
        {cuisines.map((c) => (
          <button className="tile" key={c} onClick={() => browse(c)}>
            <Photo cuisine={c} sizes="115px" />
            {c}
          </button>
        ))}
      </div>
    </section>
  );
}
export function Quantity({
  item,
  actions,
  blocked = false,
  remove = false,
}: {
  item: { id: string; name: string };
  actions: Actions;
  blocked?: boolean;
  remove?: boolean;
}) {
  const n = actions.cart?.items.find((i) => i.id === item.id)?.quantity ?? 0;
  const adjust = (next: number) => actions.change(item.id, next);
  return n ? (
    <div className="inline">
      <div className="counter">
        <button disabled={actions.locked} aria-label={"Decrease " + item.name} onClick={() => adjust(n - 1)}>
          <Minus />
        </button>
        {n}
        <button
          disabled={actions.locked || blocked || n >= 50}
          aria-label={"Increase " + item.name}
          onClick={() => adjust(n + 1)}
        >
          <Plus />
        </button>
      </div>
      {remove && (
        <button
          className="plain"
          disabled={actions.locked}
          aria-label={"Remove " + item.name}
          onClick={() => adjust(0)}
        >
          <Trash2 />
        </button>
      )}
    </div>
  ) : (
    <button className="add" disabled={actions.locked || blocked} onClick={() => adjust(1)}>
      <Plus />
      Add to cart
    </button>
  );
}
export function diet(d: Pick<Dish, "veg_type" | "jain_friendly">) {
  return { veg: "Veg", egg: "Egg", nonveg: "Non-veg" }[d.veg_type] + (d.jain_friendly ? " · Jain" : "");
}
export function Meal({
  r,
  d,
  actions,
  inMenu = false,
}: {
  r: Venue;
  d: Dish;
  actions: Actions;
  inMenu?: boolean;
}) {
  const other = actions.cart?.restaurantId && actions.cart.restaurantId !== r.id;
  const warning = d.warning || (other ? "Your cart is from " + actions.cart?.restaurantName : "");
  return (
    <article className="meal">
      {!inMenu && (
        <button className="place" onClick={() => actions.menu(r.id)}>
          <Photo cuisine={r.cuisine} />
          {r.name}
          <ArrowRight />
        </button>
      )}
      <div className="row">
        <h3>{d.name}</h3>
        <strong>₹{d.price}</strong>
      </div>
      {inMenu && (
        <small>
          {r.cuisine} · {d.prep_minutes} min prep · {d.rating}/5 · {d.id}
        </small>
      )}
      <small>
        <b className={d.veg_type === "veg" ? "green" : ""}>{diet(d)}</b> · Spice {d.spice_level}/5 ·{" "}
        {d.etaMinutes} min
      </small>
      <small>Listed allergens — {d.allergens.join(", ").replaceAll("_", " ") || "None"}</small>
      {warning && <small className="error">{warning}</small>}
      <div className="row">
        <button className="link" onClick={() => actions.ask("Suggest " + d.name + " from " + r.name, d.id)}>
          Ask Genie
        </button>
        <Quantity item={d} actions={actions} blocked={!!warning} />
      </div>
    </article>
  );
}
function Info({ r, cover = false }: { r: Venue; cover?: boolean }) {
  return (
    <div className="info">
      <div className="row">
        <h3>{r.name}</h3>
        <b className="green inline">
          <Star fill="currentColor" />
          {r.rating}
        </b>
      </div>
      <small>
        {r.cuisine} · {r.city}
      </small>
      <small className="inline">
        <Clock3 /> {Math.min(...r.dishes.map((d) => d.etaMinutes))}–
        {Math.max(...r.dishes.map((d) => d.etaMinutes))} min · From ₹
        {Math.min(...r.dishes.map((d) => d.price))}
      </small>
      <div className="row">
        <b className={r.is_open ? "green" : "error"}>{r.is_open ? "Open" : "Closed"}</b>
        {!cover && (
          <span className="inline">
            View menu <ArrowRight />
          </span>
        )}
      </div>
    </div>
  );
}
export function Restaurant({ r, actions }: { r: Venue; actions: Actions }) {
  return (
    <button className="venue" onClick={() => actions.menu(r.id)}>
      <Photo cuisine={r.cuisine} sizes="(max-width: 600px) 92vw, (max-width: 1000px) 46vw, 290px" />
      <Info r={r} />
    </button>
  );
}
export function Picks({
  menus,
  actions,
  budget,
  browse,
}: {
  menus: Venues;
  actions: Actions;
  budget?: number;
  browse: (s: string) => void;
}) {
  const open = menus
    .filter((r) => r.is_open)
    .map((r) => ({ ...r, dishes: r.dishes.filter((d) => !d.warning) }))
    .filter((r) => r.dishes.length)
    .sort((a, b) => b.rating - a.rating);
  const picks = open.map((r) => ({ r, d: [...r.dishes].sort((a, b) => b.rating - a.rating)[0] }));
  const fast = open
    .flatMap((r) => r.dishes.filter((d) => d.etaMinutes <= 30).map((d) => ({ r, d })))
    .sort((a, b) => a.d.etaMinutes - b.d.etaMinutes);
  const cheap = open
    .flatMap((r) => r.dishes.filter((d) => d.price <= (budget ?? 300)).map((d) => ({ r, d })))
    .sort((a, b) => a.d.price - b.d.price);
  function meals(title: string, list: typeof picks) {
    const unique = list.filter(({ d }, i) => list.findIndex((x) => x.d.name === d.name) === i);
    return (
      <section>
        <h2>{title}</h2>
        {unique.length ? (
          <div className="grid meals">
            {unique.slice(0, 3).map(({ r, d }) => (
              <Meal key={d.id} r={r} d={d} actions={actions} />
            ))}
          </div>
        ) : (
          <p>No dishes match right now.</p>
        )}
      </section>
    );
  }
  const popular = open.filter((r, i) => open.findIndex((v) => v.cuisine === r.cuisine) === i);
  return (
    <>
      <section>
        <div className="row">
          <h2>Top rated nearby</h2>
          <button className="link" onClick={() => browse("")}>
            All restaurants <ArrowRight />
          </button>
        </div>
        <div className="grid">
          {[...popular, ...open.filter((r) => !popular.includes(r))].slice(0, 4).map((r) => (
            <Restaurant key={r.id} r={r} actions={actions} />
          ))}
        </div>
        {!open.length && <p>No open restaurants match your preferences.</p>}
      </section>
      {meals(budget === undefined ? "Recommended in your city" : "Recommended for you", picks)}
      {meals("Delivery in 30 minutes or less", fast)}
      {meals(budget === undefined ? "Meals up to ₹300" : "Within your ₹" + budget + " budget", cheap)}
    </>
  );
}
const groups = ["All", "Veg", "Jain", "Egg", "Non-veg"];
const allergens = ["dairy", "gluten", "soy", "peanut", "tree_nut", "egg", "shellfish"];
export function Explore({
  menus,
  selected,
  initial,
  actions,
  back,
}: {
  menus: Venues;
  selected?: string;
  initial: string;
  actions: Actions;
  back: () => void;
}) {
  const [q, search] = useState("");
  const [cuisine, setCuisine] = useState(initial);
  const [group, choose] = useState("All");
  const [excluded, exclude] = useState<string[]>([]);
  const [bounds, setBounds] = useState<Record<string, string>>({});
  const venue = menus.find((r) => r.id === selected);
  const fields = venue
    ? ["Min ₹", "Max ₹", "Max minutes", "Max spice"]
    : ["Min ₹", "Max ₹", "Max minutes", "Max spice", "Min rating"];
  const match = (s: string) => s.toLowerCase().includes(q.toLowerCase().trim());
  const results = (venue ? [venue] : menus)
    .filter(
      (r) => venue || ((!cuisine || r.cuisine === cuisine) && r.rating >= Number(bounds["Min rating"] || 0)),
    )
    .map((r) => ({
      ...r,
      dishes: r.dishes.filter(
        (d) =>
          (match(d.name) || (!venue && match(r.name + " " + r.cuisine))) &&
          (group === "All" || diet(d).split(" · ").includes(group)) &&
          !d.allergens.some((a) => excluded.includes(a)) &&
          d.price >= Number(bounds["Min ₹"] || 0) &&
          d.price <= Number(bounds["Max ₹"] || Infinity) &&
          d.etaMinutes <= Number(bounds["Max minutes"] || Infinity) &&
          d.spice_level <= Number(bounds["Max spice"] || 5),
      ),
    }))
    .filter((r) => r.dishes.length);
  return (
    <section>
      {venue ? (
        <>
          <button className="link" onClick={back}>
            <ChevronLeft />
            Restaurants
          </button>
          <div className="cover">
            <Photo cuisine={venue.cuisine} sizes="(max-width: 700px) 92vw, 304px" />
            <Info r={venue} cover />
          </div>
        </>
      ) : (
        <h1>Explore restaurants</h1>
      )}
      <div className="filters">
        <input
          type="search"
          aria-label="Search menus"
          placeholder={venue ? "Search this menu" : "Restaurant, cuisine or dish"}
          value={q}
          onChange={(e) => search(e.target.value)}
        />
        {!venue && (
          <select aria-label="Cuisine" value={cuisine} onChange={(e) => setCuisine(e.target.value)}>
            <option value="">All cuisines</option>
            {cuisines.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        )}
        <button
          className="link"
          onClick={() => {
            search("");
            setCuisine("");
            choose("All");
            exclude([]);
            setBounds({});
          }}
        >
          Reset filters
        </button>
      </div>
      <div className="chips">
        {groups.map((g) => (
          <button key={g} aria-pressed={group === g} onClick={() => choose(g)}>
            {g}
          </button>
        ))}
      </div>
      <details>
        <summary>
          <SlidersHorizontal /> Price, spice, delivery{!venue && ", rating"} and allergens
        </summary>
        <div className="filters">
          {fields.map((k) => (
            <label key={k}>
              {k}
              <input
                type="number"
                min="0"
                max={/spice|rating/.test(k) ? 5 : undefined}
                step={k === "Min rating" ? 0.1 : 1}
                value={bounds[k] ?? ""}
                onChange={(e) => setBounds({ ...bounds, [k]: e.target.value })}
              />
            </label>
          ))}
        </div>
        Exclude from these results
        <div className="chips">
          {allergens.map((a) => (
            <button
              key={a}
              aria-pressed={excluded.includes(a)}
              onClick={() =>
                exclude(excluded.includes(a) ? excluded.filter((x) => x !== a) : [...excluded, a])
              }
            >
              {a.replace("_", " ")}
            </button>
          ))}
        </div>
      </details>
      <p>Photos illustrate cuisines. Prices and times reflect matching dishes.</p>
      {!results.length && <p>No matches. Try resetting the filters.</p>}
      {venue ? (
        <div className="grid meals">
          {results[0]?.dishes.map((d) => (
            <Meal inMenu key={d.id} d={d} r={venue} actions={actions} />
          ))}
        </div>
      ) : (
        <div className="grid">
          {results.map((r) => (
            <Restaurant key={r.id} r={r} actions={actions} />
          ))}
        </div>
      )}
    </section>
  );
}
