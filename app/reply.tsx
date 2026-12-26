import { Check, ShoppingBag } from "lucide-react";
import { finished, labels, shortId, stages, title, type Status } from "./order-status";

/** One order in the chat. It follows the live status, which is missing until the page has checked the order. */
export function OrderCard({ id, live }: { id: string; live?: Status }) {
  const index = live ? stages.indexOf(live.status) : -1;
  // Delivered is a step that is done, not one still going on.
  const done = !!live && finished(live.status);
  return (
    <div className="tracking">
      <h3><ShoppingBag />{live ? title(live.status) : "Your order"}</h3>
      {index >= 0 && (
        <ol aria-label="Delivery progress">
          {labels.map((label, i) => {
            const checked = i < index || (i === index && done);
            return (
              <li key={label} className={checked ? "done" : ""} aria-current={i === index ? "step" : undefined}>
                <span aria-hidden="true">{checked && <Check />}</span>
                {label}
                {checked && <span className="sr">, done</span>}
              </li>
            );
          })}
        </ol>
      )}
      <small>Order {shortId(id)}</small>
      {live && <small>Updated at {new Date(live.updatedAt).toLocaleTimeString()}</small>}
    </div>
  );
}

export function Reply({ text, offer, review }: { text: string; offer?: string; review?: boolean }) {
  if (offer) {
    const [description, ...notes] = text.split("\n");
    const parts = description.split(" · ");
    if (parts.length === 5) return <>
      <small>{parts[0]}</small>
      <div className="row"><h3>{parts[1]}</h3><strong>{parts[2]}</strong></div>
      <small>{parts[3]} · {parts[4]}</small>
      <p>{notes.join("\n")}</p>
    </>;
  }
  if (review) return <><h3>Review your order</h3><p>{text}</p></>;
  return <p>{text}</p>;
}
