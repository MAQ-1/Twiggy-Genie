import { useEffect, useEffectEvent, useState } from "react";
import { Clock3, MapPin, ShieldCheck } from "lucide-react";
import type { z } from "zod";
import type { preview } from "../server/mcp";
import type { Discovery } from "./page";
import { diet, Quantity, Photo, type Actions, type Cart, type Venues } from "./discovery";
import { Reply } from "./reply";
import { stream } from "./stream";

export type Review = z.infer<typeof preview>;
type Orders = NonNullable<Discovery>["orders"];

function Bill({ cart, budget }: { cart: Cart; budget: number }) {
  return (
    <>
      <div className="row">
        Subtotal <strong>₹{cart.total}</strong>
      </div>
      <div className="row total">
        Total <strong>₹{cart.total}</strong>
      </div>
      <span className={cart.total > budget ? "error" : "green"}>
        {cart.total > budget
          ? "Over budget by ₹" + (cart.total - budget)
          : "₹" + (budget - cart.total) + " left in your budget"}
      </span>
      <p>
        <Clock3 /> {cart.etaMinutes} min
      </p>
      <p>
        <MapPin /> {cart.address.line}, {cart.address.city}
      </p>
      {cart.warnings.map((w) => (
        <p role="alert" key={w}>
          {w}
        </p>
      ))}
    </>
  );
}
export function Basket({
  actions,
  menus,
  budget,
  browse,
  review,
}: {
  actions: Actions;
  menus?: Venues;
  budget: number;
  browse: () => void;
  review: () => void;
}) {
  const c = actions.cart;
  if (!c) return <div className="skeleton">Checking cart…</div>;
  const venue = menus?.find((r) => r.id === c.restaurantId);
  return (
    <aside aria-live="polite">
      {!c.items.length ? (
        <>
          <p>Your cart is empty.</p>
          <button onClick={browse}>Browse restaurants</button>
        </>
      ) : (
        <>
          <h3>{c.restaurantName}</h3>
          {c.items.map((i) => {
            const warning = venue?.dishes.find((d) => d.id === i.id)?.warning;
            return (
              <div className="item" key={i.id}>
                {venue && <Photo cuisine={venue.cuisine} />}
                <div>
                  <strong>{i.name}</strong>
                  <small>₹{i.price} each</small>
                  {warning && <small className="error">{warning}</small>}
                  <div className="row">
                    <Quantity item={i} actions={actions} blocked={!!warning} remove />
                    <b>₹{i.price * i.quantity}</b>
                  </div>
                </div>
              </div>
            );
          })}
          <Bill cart={c} budget={budget} />
          <button disabled={actions.locked} onClick={review}>
            Review order
          </button>
        </>
      )}
    </aside>
  );
}
export function Checkout({
  quote,
  current,
  budget,
  send,
  edit,
  busy,
}: {
  quote: Review;
  current?: Cart;
  budget: number;
  send: (s: string) => void;
  edit: () => void;
  busy: boolean;
}) {
  const [expired, expire] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => expire(true), Math.max(0, Date.parse(quote.expires) - Date.now()));
    return () => clearTimeout(timer);
  }, [quote]);
  const invalid = expired || current?.revision !== quote.revision;
  return (
    <aside>
      <h3>{quote.restaurantName}</h3>
      {quote.items.map((i) => (
        <div key={i.id}>
          <div className="row">
            <strong>
              {i.quantity} × {i.name}
            </strong>
            ₹{i.quantity * i.price}
          </div>
          <small>
            {diet(i)} · Listed allergens — {i.allergens.join(", ").replaceAll("_", " ") || "None"}
          </small>
        </div>
      ))}
      <Bill cart={quote} budget={budget} />
      <p className="green">
        <ShieldCheck /> Diet and declared allergens checked at preview
      </p>
      {invalid ? (
        <>
          <p role="alert">{expired ? "Preview expired" : "Your cart changed"}</p>
          <button disabled={busy} onClick={() => send("preview")}>
            Get fresh preview
          </button>
        </>
      ) : (
        <>
          <small>Valid until {new Date(quote.expires).toLocaleTimeString()}</small>
          {quote.stage === "second" && <strong>Above ₹2,000. Confirm again to place this order.</strong>}
          <button disabled={busy} onClick={() => send("yes")}>
            {quote.stage === "second"
              ? "Confirm again"
              : quote.warnings.length
                ? "Confirm and accept warnings"
                : "Confirm order"}
          </button>
        </>
      )}
      <button className="link" onClick={edit}>
        Edit order
      </button>
      <button className="link" disabled={busy} onClick={() => send("no")}>
        Decline
      </button>
    </aside>
  );
}
type Session = { account: string; ended: (error: unknown) => boolean };
export function Tracking({
  orders,
  initial,
  ...session
}: Session & {
  orders: Orders;
  initial?: string;
}) {
  const [selected, select] = useState(initial);
  const order = orders.find((o) => o.id === selected) ?? orders[0];
  return (
    <section>
      <h1>Track your order</h1>
      {!order ? (
        <p>No orders yet.</p>
      ) : (
        <>
          <select aria-label="Order" value={order.id} onChange={(e) => select(e.target.value)}>
            {orders.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name} · {new Date(o.placed).toLocaleString()}
              </option>
            ))}
          </select>
          <Live key={order.id} order={order} {...session} />
        </>
      )}
    </section>
  );
}
function Live({ order, account, ended }: Session & { order: Orders[number] }) {
  const [state, set] = useState("");
  const [error, fail] = useState("");
  // Kept apart from polling errors, which the next successful check clears.
  const [refused, refuse] = useState("");
  const lost = useEffectEvent((error: unknown) => {
    if (ended(error)) return;
    if (cancelling) refuse("Connection lost. Check the status below before cancelling again.");
    else fail("Could not check this order. Retrying…");
  });
  const [cancelling, cancel] = useState(false);
  const done = ["DELIVERED", "CANCELLED"].includes(state);
  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    async function read() {
      if (!document.hidden || cancelling) {
        try {
          await stream(account, { track: order.id, ...(cancelling ? { cancel: true } : {}) }, (event) => {
            if (stopped) return;
            if (event.error) (cancelling ? refuse : fail)(event.error);
            if (event.tracking) {
              set(event.tracking.status);
              fail("");
            }
          });
        } catch (error) {
          if (!stopped) lost(error);
        }
      }
      if (stopped) return;
      if (cancelling) cancel(false);
      else timer = setTimeout(read, 6000);
    }
    if (!done) void read();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [account, order.id, cancelling, done]);
  return (
    <article className="live">
      <h2>{order.name}</h2>
      {state ? <Reply text={order.id + " · " + state} /> : <p>Checking delivery…</p>}
      {refused && <p role="alert">{refused}</p>}
      {error && <p role="alert">{error}</p>}
      {!done && <p>Estimated at checkout · {order.eta} min</p>}
      {order.items.map((i) => (
        <p key={i.id}>
          {i.quantity} × {i.name}
        </p>
      ))}
      <strong>₹{order.total}</strong>
      {["PLACED", "ACCEPTED"].includes(state) && (
        <button
          disabled={cancelling}
          onClick={() => {
            if (window.confirm("Cancel this order from " + order.name + "?")) {
              refuse("");
              cancel(true);
            }
          }}
        >
          Cancel order
        </button>
      )}
    </article>
  );
}
