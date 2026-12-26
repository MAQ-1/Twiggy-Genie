import { useEffect, useEffectEvent, useState } from "react";
import { Bike, Check, CircleCheck, CircleX, CookingPot, MapPin, PackageCheck, ReceiptText } from "lucide-react";
import type { Discovery } from "./page";
import { labels, stages } from "./reply";
import { stream } from "./stream";
import { Empty } from "./ui";

type Orders = NonNullable<Discovery>["orders"];
type Session = {
  account: string;
  ended: (error: unknown) => boolean;
  // Asks Genie to put a past order back in the cart, as the chat's own Order Again does.
  again: (order: Orders[number]) => void;
  busy: boolean;
};
const steps = [
  { icon: ReceiptText, hint: "Sent to the kitchen" },
  { icon: PackageCheck, hint: "The kitchen took your order" },
  { icon: CookingPot, hint: "Your food is being cooked" },
  { icon: Bike, hint: "On the way to you" },
  { icon: CircleCheck, hint: "Enjoy your meal" },
];

export function Tracking({
  orders,
  initial,
  browse,
  ...session
}: Session & {
  orders: Orders;
  initial?: string;
  browse: () => void;
}) {
  const [selected, select] = useState(initial);
  const order = orders.find((o) => o.id === selected) ?? orders[0];
  if (!order)
    return (
      <div className="wrap slim page">
        <h1>Track your order</h1>
        <Empty title="No orders yet">
          <button onClick={browse}>Browse restaurants</button>
        </Empty>
      </div>
    );
  return (
    <div className="wrap slim page">
      {orders.length > 1 && (
        <label className="sort">
          Order
          <select value={order.id} onChange={(e) => select(e.target.value)}>
            {orders.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name} · {new Date(o.placed).toLocaleString()}
              </option>
            ))}
          </select>
        </label>
      )}
      <Live key={order.id} order={order} {...session} />
    </div>
  );
}
function Live({ order, account, ended, again, busy }: Session & { order: Orders[number] }) {
  const [state, set] = useState("");
  const [checked, check] = useState("");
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
              check(new Date().toLocaleTimeString());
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
  const cancelled = state === "CANCELLED";
  const now = stages.indexOf(state);
  return (
    <article className="live">
      <div className="pageHead">
        <div>
          <small>
            Order {order.id} • {order.name}
          </small>
          <h1 aria-live="polite">{cancelled ? "Order cancelled" : (labels[now] ?? (state || "Checking delivery…"))}</h1>
        </div>
        {!done && (
          <span className="badge big">
            {order.eta} min <small>estimated at checkout</small>
          </span>
        )}
      </div>
      {refused && <p role="alert">{refused}</p>}
      {error && <p role="alert">{error}</p>}
      <section className="card">
        {cancelled ? (
          <p>
            <CircleX /> This order was cancelled. Nothing was charged.
          </p>
        ) : (
          <ol className="steps" aria-label="Delivery progress">
            {steps.map(({ icon: Icon, hint }, i) => (
              <li
                key={hint}
                className={i < now ? "done" : ""}
                aria-current={i === now ? "step" : undefined}
              >
                <span>{i < now ? <Check /> : <Icon />}</span>
                <strong>{labels[i]}</strong>
                <small>{hint}</small>
              </li>
            ))}
          </ol>
        )}
        <div className="row simulator">
          <small>
            {done
              ? "Simulated order. Final status."
              : "Simulated order. The status moves on by itself and is checked every few seconds."}
          </small>
          {checked && <small>Checked at {checked}</small>}
        </div>
      </section>
      <div className="grid two">
        <section className="card">
          <h2>
            <MapPin /> Delivery
          </h2>
          <p>{done ? "Delivery address" : "Delivering to"}: {order.address}</p>
          <small>Rider details and a live map aren’t available for simulated orders.</small>
          <div className="inline">
            <button className="outline" disabled={busy} onClick={() => again(order)}>
              Order again
            </button>
            {["PLACED", "ACCEPTED"].includes(state) && (
              <button
                className="outline danger"
                disabled={cancelling}
                onClick={() => {
                  if (window.confirm("Cancel this order from " + order.name + "?")) {
                    refuse("");
                    cancel(true);
                  }
                }}
              >
                {cancelling ? "Cancelling…" : "Cancel order"}
              </button>
            )}
          </div>
        </section>
        <section className="card">
          <h2>Order items</h2>
          {order.items.map((i) => (
            <div className="row" key={i.id}>
              <span>
                {i.quantity} × {i.name}
              </span>
              <span>₹{i.quantity * i.price}</span>
            </div>
          ))}
          <div className="row total">
            Total <strong>₹{order.total}</strong>
          </div>
        </section>
      </div>
    </article>
  );
}
