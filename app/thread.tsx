"use client";

import { motion, AnimatePresence } from "framer-motion";
import { Meal, Restaurant, type Actions, type Venues } from "./discovery";
import { Reply } from "./reply";
import { ActivityLog, OrderPreviewCard } from "./genie-ui";
import type { Update } from "./stream";
import type { Review } from "./orders";

type Props = {
  menus?: Venues;
  actions: Actions;
  suggestion?: string;
  /** The confirmation ID the user can still approve. */
  confirmation?: string;
  review: () => void;
  orders: (id?: string) => void;
  /** Called when user taps Confirm on the in-chat order preview. */
  onConfirm: (confirmationId: string) => void;
  /** Called when user taps Decline. */
  onDecline: (confirmationId: string) => void;
  busy: boolean;
  /** Quotes keyed by confirmationId — stored so they survive new messages. */
  quotes: Map<string, Review>;
};

function Answer({
  line,
  menus,
  actions,
  suggestion,
  confirmation,
  review,
  orders,
  onConfirm,
  onDecline,
  busy,
  quotes,
}: Props & { line: Update }) {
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

  // If this message carries a confirmation, show the rich preview card instead
  // of the plain "Review and confirm" button.
  const quote = line.confirmation ? quotes.get(line.confirmation) : undefined;

  return (
    <motion.div
      className="reply"
      initial={{ opacity: 0, y: 10, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.3, ease: [0.2, 0, 0, 1] }}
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

      {/* Rich order preview card — shown when we have the quote object */}
      {line.confirmation && quote && (
        <OrderPreviewCard
          quote={quote}
          busy={busy}
          onConfirm={() => onConfirm(line.confirmation!)}
          onDecline={() => onDecline(line.confirmation!)}
        />
      )}

      {/* Fallback button if quote not yet loaded */}
      {line.confirmation && !quote && line.confirmation === confirmation && (
        <button onClick={review}>Review and confirm</button>
      )}

      {tracking && (
        <button onClick={() => orders(tracking[1])}>Open live tracker</button>
      )}
      {line.orders && (
        <button onClick={() => orders()}>Check Orders</button>
      )}

      {/* Completed activity log — compact, expandable */}
      {line.completedActivities && line.completedActivities.length > 0 && (
        <ActivityLog activities={line.completedActivities} />
      )}
    </motion.div>
  );
}

export function Thread({ messages, ...props }: Props & { messages: Update[] }) {
  return (
    <AnimatePresence initial={false}>
      {messages.map((line, i) =>
        line.mine ? (
          <motion.p
            key={i}
            className="mine"
            initial={{ opacity: 0, x: 16, scale: 0.95 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            transition={{ type: "spring", stiffness: 350, damping: 28 }}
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
