import { CheckCircle2 } from "lucide-react";
import { Meal, Restaurant, type Actions, type Venues } from "./discovery";
import { Reply } from "./reply";
import type { Update } from "./stream";
import { GenieMark } from "./ui";

type Props = {
  menus?: Venues;
  actions: Actions;
  suggestion?: string;
  // The confirmation the user can still approve.
  confirmation?: string;
  review: () => void;
  orders: (id?: string) => void;
};

function Step({ activity: a }: { activity: NonNullable<Update["activity"]> }) {
  return (
    <details className="activity">
      <summary>
        {a.state === "Completed" && <CheckCircle2 />}
        {a.label} · {a.state}
      </summary>
      <small>
        {a.name} {a.duration !== undefined && " · " + a.duration + " ms"} {a.result}
      </small>
      {a.state === "Completed" && ["preview_order", "add_to_cart"].includes(a.name) && (
        <small>Diet and declared allergens verified</small>
      )}
    </details>
  );
}

function Answer({ line, menus, actions, suggestion, confirmation, review, orders }: Props & { line: Update }) {
  const choices = line.choices ?? (line.dishId ? [line.dishId] : []);
  const cards = choices.map((id) => {
    const r = menus?.find((v) => v.id === id || v.dishes.some((d) => d.id === id));
    const d = r?.dishes.find((d) => d.id === id);
    if (!r) return null;
    return d ? (
      <Meal key={id} r={r} d={d} actions={actions} />
    ) : (
      <Restaurant key={id} r={r} actions={actions} />
    );
  });
  const tracking = line.text?.match(/^(?:Order placed · )?([a-f0-9-]{36})(?: · [A-Z_]+)?$/);
  return (
    <div className="reply">
      <GenieMark />
      <div>
        {line.error ? (
          <p role="alert">{line.error}</p>
        ) : line.dishId && cards[0] ? (
          <>
            <div>{cards}</div>
            {line.suggestion === suggestion && <p>{line.text?.split("\n")[1]}</p>}
          </>
        ) : (
          <>
            {line.text && (
              <Reply text={line.text} offer={line.suggestion} review={line.confirmation} time={line.time} />
            )}
            {cards}
          </>
        )}
        {line.confirmation && line.confirmation === confirmation && (
          <button onClick={review}>Review confirmation</button>
        )}
        {tracking && <button onClick={() => orders(tracking[1])}>Track order</button>}
        {line.orders && <button onClick={() => orders()}>Check Orders</button>}
      </div>
    </div>
  );
}

export function Thread({ messages, ...props }: Props & { messages: Update[] }) {
  return messages.map((line, i) =>
    line.activity ? (
      <Step key={i} activity={line.activity} />
    ) : line.mine ? (
      <p key={i} className="mine">
        {line.text}
      </p>
    ) : (
      <Answer key={i} line={line} {...props} />
    ),
  );
}
