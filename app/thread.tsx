"use client";

import { CheckCircle2 } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { Meal, Restaurant, type Actions, type Venues } from "./discovery";
import { Reply } from "./reply";
import type { Update } from "./stream";

type Props = {
  menus?: Venues;
  actions: Actions;
  suggestion?: string;
  confirmation?: string;
  review: () => void;
  orders: (id?: string) => void;
};

function Step({ activity: a }: { activity: NonNullable<Update["activity"]> }) {
  return (
    <motion.details
      className="activity"
      initial={{ opacity: 0, x: -8 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ duration: 0.25 }}
    >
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
    </motion.details>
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
    <motion.div
      className="reply"
      initial={{ opacity: 0, y: 12, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.32, ease: [0.2, 0, 0, 1] }}
    >
      {line.error ? (
        <p role="alert">{line.error}</p>
      ) : line.dishId && cards[0] ? (
        <>
          {cards}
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
        <button onClick={review}>Review and confirm</button>
      )}
      {tracking && <button onClick={() => orders(tracking[1])}>Open live tracker</button>}
      {line.orders && <button onClick={() => orders()}>Check Orders</button>}
    </motion.div>
  );
}

export function Thread({ messages, ...props }: Props & { messages: Update[] }) {
  return (
    <AnimatePresence initial={false}>
      {messages.map((line, i) =>
        line.activity ? (
          <Step key={i} activity={line.activity} />
        ) : line.mine ? (
          <motion.p
            key={i}
            className="mine"
            initial={{ opacity: 0, x: 20, scale: 0.96 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            transition={{ duration: 0.28, ease: [0.2, 0, 0, 1] }}
          >
            {line.text}
          </motion.p>
        ) : (
          <Answer key={i} line={line} {...props} />
        ),
      )}
    </AnimatePresence>
  );
}
