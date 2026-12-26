"use client";

import { motion, AnimatePresence } from "framer-motion";
import { MapPin } from "lucide-react";
import { Meal, Restaurant, type Actions, type Venues } from "./discovery";
import { Reply } from "./reply";
import { ActivityLog, CartCard, OrderPreviewCard, type PreviewActions } from "./genie-ui";
import { cardState, type Outcome } from "./preview";
import type { Update } from "./stream";
import type { Review } from "./orders";

type Props = {
  menus?: Venues;
  actions: Actions;
  suggestion?: string;
  /** The confirmation ID the user can still approve. */
  confirmation?: string;
  orders: (id?: string) => void;
  busy: boolean;
  /** Quotes keyed by confirmationId — stored so they survive new messages. */
  quotes: Map<string, Review>;
  /** How each answered preview ended. */
  outcomes: Record<string, Outcome>;
  /** The preview button being handled right now. */
  pressed?: { id: string; button: "confirm" | "cancel" };
  /** Ticks over when the live preview expires. */
  time: number;
  previewActions: PreviewActions;
  openCart: () => void;
  /** Answers a yes or no question about the cart. */
  answer: (text: "yes" | "no", label: string) => void;
};

const previewed = (line: Update) => !!line.confirmation || !!line.preview;
const ordered = (line: Update) => line.text?.startsWith("Order placed · ");

function Answer({
  line,
  menus,
  actions,
  suggestion,
  confirmation,
  orders,
  busy,
  quotes,
  outcomes,
  pressed,
  time,
  previewActions,
  openCart,
  answer,
  latest,
  newestCart,
  newest,
}: Props & { line: Update; latest: boolean; newestCart: boolean; newest: boolean }) {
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

  const placed = ordered(line);
  const tracking = line.text?.match(/^(?:Order placed · )?([a-f0-9-]{36})(?: · [A-Z_]+)?$/);

  // An order preview is shown as a card with its own buttons.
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
          {line.updated && (
            <CartCard update={line.updated} latest={newestCart} menus={menus} actions={actions} open={openCart} />
          )}
          {line.text && !quote && !line.updated && (
            <Reply text={line.text} offer={line.suggestion} review={previewed(line)} time={line.time} />
          )}
          {line.address && <p><MapPin /> {line.address}</p>}
          {cards}
        </>
      )}

      {/* After a reload only the text is left, so the card just offers a fresh preview. */}
      {previewed(line) && (
        <OrderPreviewCard
          quote={quote}
          state={cardState(quote, {
            confirmation,
            latest,
            time,
            revision: actions.cart?.revision,
            items: actions.cart?.items.length ?? 0,
            outcome: line.confirmation ? outcomes[line.confirmation] : undefined,
          })}
          busy={busy || actions.locked}
          pressed={pressed && pressed.id === line.confirmation ? pressed.button : undefined}
          actions={previewActions}
        />
      )}

      {line.asks && newest && (
        <div className="replyAnswers">
          <button disabled={busy || actions.locked} onClick={() => answer("yes", line.asks!)}>{line.asks}</button>
          <button className="outline" disabled={busy || actions.locked} onClick={() => answer("no", "Not now")}>Not now</button>
        </div>
      )}

      {tracking && (
        <button onClick={() => orders(tracking[1])}>{placed ? "View order" : "Open live tracker"}</button>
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
  const last = messages.findLastIndex(previewed);
  // Ordering empties the cart, so no card from before it is current.
  const cart = messages.findLastIndex((line) => line.updated || ordered(line));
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
          <Answer key={i} line={line} latest={i === last} newestCart={i === cart} newest={i === messages.length - 1} {...props} />
        ),
      )}
    </AnimatePresence>
  );
}
