import { Clock3, MapPin, Utensils } from "lucide-react";
import type { z } from "zod";
import type { preview } from "../server/mcp";
import { Photo, Quantity, type Actions, type Cart, type Venues } from "./discovery";

export type Review = z.infer<typeof preview>;
export const pieces = (n: number) => n + (n === 1 ? " item" : " items");

export function Budget({ total, budget }: { total: number; budget: number }) {
  return total > budget ? (
    <p className="error">Over budget by ₹{total - budget}</p>
  ) : (
    <p className="green">₹{budget - total} left in your budget</p>
  );
}
// Compact lines add a photo and leave removing to the minus button, for narrow places like the chat.
export function Lines({ cart, menus, actions, compact = false }: {
  cart: Pick<Cart, "restaurantId" | "items">; menus?: Venues; actions: Actions; compact?: boolean;
}) {
  const venue = menus?.find((r) => r.id === cart.restaurantId);
  return cart.items.map((i) => {
    const warning = venue?.dishes.find((d) => d.id === i.id)?.warning;
    return (
      <div className="item" key={i.id}>
        {compact && <span className="thumb">{venue ? <Photo cuisine={venue.cuisine} sizes="48px" /> : <Utensils />}</span>}
        <div>
          <strong>{i.name}</strong>
          <small>
            ₹{i.price * i.quantity}
            {i.quantity > 1 && " • ₹" + i.price + " each"}
          </small>
          {warning && <small className="error">{warning}</small>}
        </div>
        {actions.cart ? (
          <Quantity item={i} actions={actions} blocked={!!warning} remove={!compact} />
        ) : (
          <span>× {i.quantity}</span>
        )}
      </div>
    );
  });
}
export function Basket({
  actions,
  menus,
  budget,
  browse,
  checkout,
  heading = false,
}: {
  actions: Actions;
  menus?: Venues;
  budget: number;
  browse: () => void;
  checkout: () => void;
  heading?: boolean;
}) {
  const c = actions.cart;
  if (!c)
    return (
      <div className="skeleton small" role="status">
        Checking cart…
      </div>
    );
  const count = c.items.reduce((n, i) => n + i.quantity, 0);
  return (
    <div className="basket" aria-live="polite">
      {heading && (
        <div className="row rule">
          <h2>Your cart</h2>
          <span>{pieces(count)}</span>
        </div>
      )}
      {!c.items.length ? (
        <>
          <p>Your cart is empty.</p>
          <button className="outline" onClick={browse}>
            Browse restaurants
          </button>
        </>
      ) : (
        <>
          <h3>{c.restaurantName}</h3>
          <div className="scroll">
            <Lines cart={c} menus={menus} actions={actions} />
            <p>
              <Clock3 /> {c.etaMinutes} min
            </p>
            <p>
              <MapPin /> {c.address.line}, {c.address.city}
            </p>
            {c.warnings.map((w) => (
              <p role="alert" key={w}>
                {w}
              </p>
            ))}
          </div>
          <div className="basketEnd">
            <div className="row total">
              Subtotal <strong>₹{c.total}</strong>
            </div>
            <Budget total={c.total} budget={budget} />
            <button className="wide" disabled={actions.locked} onClick={checkout}>
              Proceed to checkout
            </button>
          </div>
        </>
      )}
    </div>
  );
}
