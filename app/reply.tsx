import { ShoppingBag } from "lucide-react";

export const stages = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"];
export const labels = ["Order placed", "Accepted", "Preparing", "Out for delivery", "Delivered"];

export function Reply({ text, order, offer, review, time }: {
  text: string; order?: { orderId: string; status: string }; offer?: string; review?: boolean; time?: number;
}) {
  // Keep the complete server message if the response format changes.
  if (order) {
    const { status } = order;
    const index = stages.indexOf(status);
    if (index >= 0 || status === "CANCELLED") return <div className="tracking">
      <h3><ShoppingBag />{labels[index] ?? "Order cancelled"}</h3>
      {index >= 0 && <ol aria-label="Delivery progress">{labels.map((label, i) =>
        <li key={label} className={i <= index ? "reached" : ""} aria-current={i === index ? "step" : undefined}>
          {label}
        </li>)}</ol>}
      <small>Order {order.orderId}</small>
      {time && <small>Checked at {new Date(time).toLocaleTimeString()}</small>}
    </div>;
  }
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
