import { useEffect, useState } from "react";
import { Banknote, CircleCheck, MapPin, ShieldCheck } from "lucide-react";
import { allergenLabel, diet, type Actions, type Cart, type Venues } from "./discovery";
import { Budget, Lines, type Review } from "./orders";
import { changedRules, outdated } from "./preview";
import { Empty } from "./ui";

export type Placed = { id: string; name: string; total: number };

function Approval({
  quote,
  cart,
  busy,
  preview,
  answer,
}: {
  quote: Review;
  cart: Cart;
  busy: boolean;
  preview: () => void;
  answer: (text: "yes" | "no") => void;
}) {
  const [expired, expire] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => expire(true), Math.max(0, Date.parse(quote.expires) - Date.now()));
    return () => clearTimeout(timer);
  }, [quote]);
  const ruled = outdated(quote, cart.policyVersion);
  if (expired || ruled || cart.revision !== quote.revision)
    return (
      <>
        <p role="alert">{expired ? "This preview expired." : ruled ? changedRules : "Your cart changed."}</p>
        <button className="wide" disabled={busy} onClick={preview}>
          Get fresh preview
        </button>
      </>
    );
  return (
    <>
      <p className="green">
        <ShieldCheck /> Diet and declared allergens checked at preview
      </p>
      {quote.warnings.map((w) => (
        <p role="alert" key={w}>
          {w}
        </p>
      ))}
      {quote.stage === "second" && <strong>Above ₹2,000. Confirm again to place this order.</strong>}
      <button className="wide" disabled={busy} onClick={() => answer("yes")}>
        {busy
          ? "Please wait…"
          : (quote.stage === "second"
              ? "Confirm again"
              : quote.warnings.length
                ? "Confirm and accept warnings"
                : "Confirm order") +
            " • ₹" +
            quote.total}
      </button>
      <div className="row">
        <small>Valid until {new Date(quote.expires).toLocaleTimeString()}</small>
        <button className="link" disabled={busy} onClick={() => answer("no")}>
          Decline
        </button>
      </div>
    </>
  );
}

export function Checkout({
  actions,
  menus,
  budget,
  quote,
  placed,
  busy,
  preview,
  answer,
  address,
  browse,
  track,
}: {
  actions: Actions;
  menus?: Venues;
  budget: number;
  quote?: Review;
  placed?: Placed;
  busy: boolean;
  preview: () => void;
  answer: (text: "yes" | "no") => void;
  address: () => void;
  browse: () => void;
  track: (id: string) => void;
}) {
  const cart = actions.cart;
  if (placed)
    return (
      <div className="wrap narrow page">
        <section className="card confirmed" role="status">
          <CircleCheck />
          <h1>Order confirmed</h1>
          <p>
            {placed.name} has received your order for ₹{placed.total}.
          </p>
          <small>Order {placed.id}</small>
          <button onClick={() => track(placed.id)}>Track live order</button>
        </section>
      </div>
    );
  if (!cart)
    return (
      <div className="wrap narrow page">
        <div className="skeleton" role="status">
          Checking cart…
        </div>
      </div>
    );
  return (
    <div className="wrap narrow page">
      <h1>Review and place order</h1>
      {!cart.items.length ? (
        <Empty title="Your cart is empty">
          <button onClick={browse}>Browse restaurants</button>
        </Empty>
      ) : (
        <div className="split paying">
          <div className="stack">
            <section className="card">
              <div className="row">
                <h2>
                  <MapPin /> Delivery address
                </h2>
                <span className="badge">{cart.etaMinutes} min</span>
              </div>
              <div className="chosen">
                <div>
                  <strong>{cart.address.city}</strong>
                  <p>{cart.address.line}</p>
                </div>
                <CircleCheck />
              </div>
              <div className="row">
                <small>Delivery instructions aren’t supported yet.</small>
                <button className="link" onClick={address}>
                  Change address
                </button>
              </div>
            </section>
            <section className="card">
              <h2>
                <Banknote /> Payment method
              </h2>
              <div className="chosen">
                <div>
                  <strong>No payment needed</strong>
                  <p>Twiggy orders are simulated, so nothing is charged.</p>
                </div>
                <CircleCheck />
              </div>
              <small>UPI, cards and cash on delivery aren’t available.</small>
            </section>
          </div>
          <aside className="card" aria-label="Order summary">
            <div className="rule">
              <h2>Order summary</h2>
              <p>
                {cart.restaurantName} • {cart.address.city}
              </p>
            </div>
            <Lines cart={cart} menus={menus} actions={actions} />
            <details>
              <summary>Diet and allergens</summary>
              {cart.items.map((i) => (
                <p key={i.id}>
                  {i.name}: {diet(i)}. {allergenLabel(i)}.
                </p>
              ))}
            </details>
            <div className="bill">
              <div className="row">
                Item subtotal <span>₹{cart.total}</span>
              </div>
              <div className="row">
                Delivery, taxes and packaging <span>None added</span>
              </div>
              <div className="row total">
                Order total <strong>₹{cart.total}</strong>
              </div>
              <Budget total={cart.total} budget={budget} />
            </div>
            {quote ? (
              <Approval
                key={quote.confirmationId}
                quote={quote}
                cart={cart}
                busy={busy || actions.locked}
                preview={preview}
                answer={answer}
              />
            ) : (
              <>
                {cart.warnings.map((w) => (
                  <p role="alert" key={w}>
                    {w}
                  </p>
                ))}
                <p>Twiggy checks availability and your food restrictions before you confirm.</p>
                <button className="wide" disabled={busy || actions.locked} onClick={preview}>
                  {busy ? "Please wait…" : "Review order • ₹" + cart.total}
                </button>
              </>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}
