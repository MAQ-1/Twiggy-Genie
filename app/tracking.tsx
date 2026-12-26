import { useEffect, useState } from "react";
import { Bike, Check, CircleCheck, CircleX, CookingPot, MapPin, PackageCheck, ReceiptText } from "lucide-react";
import type { Discovery } from "./page";
import { labels, stages } from "./reply";
import { Empty } from "./ui";
import { finished, type Tracker } from "./use-active-order";

type Orders = NonNullable<Discovery>["orders"];
type Session = {
  tracker: Tracker;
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
function Live({ order, tracker, again, busy }: Session & { order: Orders[number] }) {
  const { checked, error, refused, cancelling, watch, cancel } = tracker;
  const state = checked[order.id]?.status ?? order.status;
  const done = finished(state);
  // The shared loop also follows the order on this page.
  useEffect(() => {
    watch(order.id);
    return () => watch(undefined);
  }, [order.id, watch]);
  const cancelled = state === "CANCELLED";
  const now = stages.indexOf(state);
  return (
    <article className="live">
      <div className="pageHead">
        <div>
          <small>
            Order {order.id} • {order.name}
          </small>
          <h1 aria-live="polite">{cancelled ? "Order cancelled" : (labels[now] ?? state)}</h1>
        </div>
        {!done && (
          <span className="badge big">
            {order.eta} min <small>estimated at checkout</small>
          </span>
        )}
      </div>
      {refused?.id === order.id && <p role="alert">{refused.text}</p>}
      {error?.id === order.id && <p role="alert">{error.text}</p>}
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
          {checked[order.id] && <small>Checked at {new Date(checked[order.id].at).toLocaleTimeString()}</small>}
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
                disabled={!!cancelling}
                onClick={() => {
                  if (window.confirm("Cancel this order from " + order.name + "?")) void cancel(order.id);
                }}
              >
                {cancelling === order.id ? "Cancelling…" : "Cancel order"}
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
