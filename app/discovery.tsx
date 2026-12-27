import Image from "next/image";
import { ChevronRight, Minus, Plus, Star, Trash2 } from "lucide-react";
import type { Discovery } from "./(site)/page";
import type { z } from "zod";
import type { cart } from "../server/mcp";
export type Cart = z.infer<typeof cart>;
export type Venues = NonNullable<Discovery>["venues"];
export type Venue = Venues[number];
export type Dish = Venue["dishes"][number];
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
// Set eager for photos at the top of a page.
export function Photo({ cuisine, sizes = "112px", eager }: { cuisine: string; sizes?: string; eager?: boolean }) {
  return (
    <Image
      src={"/food/" + photos[cuisine] + ".webp"}
      alt=""
      width={700}
      height={520}
      sizes={sizes}
      loading={eager ? "eager" : "lazy"}
    />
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
        <span key={n}>{n}</span>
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
          className="icon"
          disabled={actions.locked}
          aria-label={"Remove " + item.name}
          onClick={() => adjust(0)}
        >
          <Trash2 />
        </button>
      )}
    </div>
  ) : (
    <button
      className="add"
      aria-label={"Add " + item.name + " to cart"}
      disabled={actions.locked || blocked}
      onClick={() => adjust(1)}
    >
      <Plus />
      Add
    </button>
  );
}
export function diet(d: Pick<Dish, "veg_type" | "jain_friendly">) {
  return { veg: "Veg", egg: "Egg", nonveg: "Non-veg" }[d.veg_type] + (d.jain_friendly ? " · Jain" : "");
}
export function allergenLabel(d: Pick<Dish, "allergens">) {
  return d.allergens.length
    ? "Lists " + d.allergens.join(", ").replaceAll("_", " ")
    : "No allergens listed";
}
export function minutes(r: Venue) {
  const times = r.dishes.map((d) => d.etaMinutes);
  const [low, high] = [Math.min(...times), Math.max(...times)];
  return (low === high ? low : low + "–" + high) + " min";
}
export const lowest = (r: Venue) => Math.min(...r.dishes.map((d) => d.price));

type Layout = "feature" | "line" | "menu" | "chat";
const sizes: Record<Layout, string> = {
  feature: "(max-width: 767px) 92vw, 500px",
  line: "96px",
  menu: "112px",
  chat: "1px",
};
export function Meal({
  r,
  d,
  actions,
  layout = "chat",
}: {
  r: Venue;
  d: Dish;
  actions: Actions;
  layout?: Layout;
}) {
  const other = actions.cart?.restaurantId && actions.cart.restaurantId !== r.id;
  const warning = d.warning || (other ? "Your cart is from " + actions.cart?.restaurantName : "");
  return (
    <article className={"meal " + layout}>
      {layout !== "chat" && <Photo cuisine={r.cuisine} sizes={sizes[layout]} />}
      <div className="about">
        <p className="meta">
          <span className={"diet " + d.veg_type}>{diet(d)}</span>
          <span>{d.etaMinutes} min</span>
          <span>Spice {d.spice_level}/5</span>
        </p>
        <h3>{d.name}</h3>
        <p>
          {layout === "menu" ? (
            d.rating + "\u00a0★ • " + d.prep_minutes + " min prep • " + d.id
          ) : (
            <>
              <button className="link" onClick={() => actions.menu(r.id)}>
                {r.name}
              </button>{" "}
              • {r.cuisine} • {d.rating}&nbsp;★
            </>
          )}
        </p>
        <p className="allergens">{allergenLabel(d)}</p>
        {warning && <p className="error">{warning}</p>}
      </div>
      <div className="price">
        <strong>₹{d.price}</strong>
        {layout !== "chat" && (
          <button
            className="link"
            aria-label={"Ask Genie about " + d.name}
            onClick={() => actions.ask("Suggest " + d.name + " from " + r.name, d.id)}
          >
            Ask Genie
          </button>
        )}
      </div>
      <div className="act">
        <Quantity item={d} actions={actions} blocked={!!warning} />
      </div>
    </article>
  );
}
export function Rating({ value }: { value: number }) {
  return (
    <span className="rating">
      {value} <Star fill="currentColor" aria-hidden="true" />
    </span>
  );
}
export function Restaurant({ r, actions, note, eager }: { r: Venue; actions: Actions; note?: string; eager?: boolean }) {
  const veg = r.dishes.filter((d) => d.veg_type === "veg").length;
  return (
    <button className="venue" onClick={() => actions.menu(r.id)}>
      <Photo cuisine={r.cuisine} sizes="(max-width: 767px) 92vw, 440px" eager={eager} />
      <span className="info">
        <span className="row">
          <strong>{r.name}</strong>
          <Rating value={r.rating} />
        </span>
        <span>
          {r.cuisine} • {minutes(r)} • from ₹{lowest(r)}
        </span>
        <span className="row status">
          <b>{note ?? veg + " veg of " + r.dishes.length + " dishes"}</b>
          <b className={r.is_open ? "green" : ""}>{r.is_open ? "Open now" : "Closed"}</b>
        </span>
      </span>
    </button>
  );
}
// One line per kitchen, for short lists.
export function Kitchen({ r, note, open }: { r: Venue; note?: string; open: () => void }) {
  return (
    <button className="kitchen" onClick={open}>
      <span>
        <strong>{r.name}</strong>
        <small>
          {r.cuisine} • {r.rating}&nbsp;★ • {minutes(r)} • {note ?? "from ₹" + lowest(r)}
        </small>
      </span>
      <ChevronRight />
    </button>
  );
}
