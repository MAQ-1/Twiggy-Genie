"use client";

/**
 * Rich UI components used exclusively inside the Genie chat window.
 * Kept separate from orders.tsx / reply.tsx to avoid mixing concerns.
 */

import { useEffect, useState } from "react";
import {
  ArrowRight, CheckCircle2, ChevronDown, Clock3, MapPin, ShieldCheck, AlertTriangle, Sparkles,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import type { Actions, Venues } from "./discovery";
import { Lines, pieces, type Review } from "./orders";
import { cartCard, type CardState } from "./preview";
import type { Activity } from "../server/genie-tools";
import type { CartUpdate } from "../server/genie";

/* ─── Thinking pill ──────────────────────────────────── */

// Labels rotate while Genie is working.
const THINKING_LABELS = [
  "Searching kitchens…",
  "Checking your diet…",
  "Looking at prices…",
  "Comparing options…",
  "Checking allergens…",
  "Fetching the menu…",
  "Almost there…",
];

export function ThinkingPill({ activities }: { activities: Activity[] }) {
  // Rotate through thinking labels every 1.8 s while running.
  const [idx, setIdx] = useState(0);

  // Pick a label that reflects the latest activity name if we can.
  const latest = activities[activities.length - 1];
  const activityLabel = latest
    ? {
        search_restaurants: "Searching kitchens…",
        get_menu:           "Fetching the menu…",
        add_to_cart:        "Adding to your cart…",
        view_cart:          "Checking your cart…",
        preview_order:      "Preparing your order…",
        place_order:        "Placing your order…",
        track_order:        "Checking delivery…",
        cancel_order:       "Cancelling order…",
      }[latest.name as string] ?? null
    : null;

  useEffect(() => {
    if (activityLabel) return; // pinned to activity label
    const t = setInterval(() => setIdx((i) => (i + 1) % THINKING_LABELS.length), 1800);
    return () => clearInterval(t);
  }, [activityLabel]);

  const label = activityLabel ?? THINKING_LABELS[idx];

  return (
    <motion.div
      className="thinkingPill"
      initial={{ opacity: 0, scale: 0.85, x: -8 }}
      animate={{ opacity: 1, scale: 1, x: 0 }}
      exit={{ opacity: 0, scale: 0.85, x: -8 }}
      transition={{ type: "spring", stiffness: 340, damping: 26 }}
    >
      <div className="thinkingDots">
        <span /><span /><span />
      </div>
      <AnimatePresence mode="wait">
        <motion.span
          key={label}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.22 }}
        >
          {label}
        </motion.span>
      </AnimatePresence>
    </motion.div>
  );
}

/* ─── What a turn did ────────────────────────────────── */

export function ActivityLog({ activities }: { activities: Activity[] }) {
  if (!activities.length) return null;
  const missed = activities.filter((a) => a.state === "Failed").length;
  return (
    <motion.details
      className="activityLog"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.3 }}
    >
      <summary>
        {missed ? <AlertTriangle className="missed" /> : <CheckCircle2 />}
        {activities.length} step{activities.length > 1 ? "s" : ""}{missed ? ", " + missed + " not completed" : " completed"}
        <ChevronDown style={{ width: 11, height: 11, marginLeft: 2 }} />
      </summary>
      <div>
        {activities.map((a, i) => (
          <small key={i} style={{ display: "flex", gap: 4, alignItems: "center", color: "var(--secondary)" }}>
            {a.state === "Failed" ? (
              <AlertTriangle className="missed" style={{ width: 10, height: 10, flexShrink: 0 }} />
            ) : (
              <CheckCircle2 style={{ width: 10, height: 10, color: "var(--veg)", flexShrink: 0 }} />
            )}
            {a.label}
            {a.state === "Failed" && (a.result === "Unavailable" ? " · failed" : " · refused")}
            {a.duration !== undefined && (
              <span style={{ marginLeft: "auto", opacity: 0.6 }}>{a.duration}ms</span>
            )}
          </small>
        ))}
      </div>
    </motion.details>
  );
}

/* ─── Cart update card ───────────────────────────────── */

export function CartCard({
  update,
  latest,
  menus,
  actions,
  open,
}: {
  update: CartUpdate;
  /** Only the newest card can be edited. Earlier ones shrink to one line. */
  latest: boolean;
  menus?: Venues;
  actions: Actions;
  open: () => void;
}) {
  const { title, cart } = cartCard(update, actions.cart, latest);
  const count = cart.items.reduce((n, i) => n + i.quantity, 0);
  return (
    <motion.section
      className={latest ? "cartCard" : "cartCard over"}
      aria-label={title}
      initial={{ opacity: 0, y: 14, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ type: "spring", stiffness: 300, damping: 26 }}
    >
      <header>
        <motion.span
          className="cartCard-check"
          initial={{ scale: 0 }}
          animate={{ scale: 1 }}
          transition={{ type: "spring", stiffness: 420, damping: 16, delay: 0.12 }}
        >
          <CheckCircle2 />
        </motion.span>
        <div>
          <h3>{title}</h3>
          {count > 0 && (
            <small>
              {latest ? cart.restaurantName + " • " + pieces(count) : pieces(count) + " • ₹" + cart.total}
            </small>
          )}
        </div>
      </header>

      {latest && count > 0 && (
        <>
          <div className="cartCard-items">
            <Lines cart={cart} menus={menus} actions={actions} compact />
          </div>

          <dl>
            <div>
              <dt>Subtotal</dt>
              <dd key={cart.total}>₹{cart.total}</dd>
            </div>
            <div>
              <dt>Estimated delivery</dt>
              <dd key={cart.etaMinutes}>
                <Clock3 /> {cart.etaMinutes} min
              </dd>
            </div>
          </dl>

          {cart.warnings.length > 0 && (
            <div className="cartCard-warning" role="note" aria-label="Before you order">
              <AlertTriangle />
              <div>
                {cart.warnings.map((w) => (
                  <p key={w}>{w}</p>
                ))}
              </div>
            </div>
          )}

          <button className="cartCard-open" onClick={open}>
            Preview Cart <ArrowRight />
          </button>
        </>
      )}
    </motion.section>
  );
}

/* ─── Order preview card (in-chat) ──────────────────── */

export type PreviewActions = {
  confirm: () => void;
  edit: () => void;
  cancel: () => void;
  again: () => void;
};

export function OrderPreviewCard({
  quote,
  state,
  busy,
  pressed,
  actions,
}: {
  quote?: Review;
  state: CardState;
  busy: boolean;
  /** The button on this card that is being handled. */
  pressed?: "confirm" | "cancel";
  actions: PreviewActions;
}) {
  const second = quote?.stage === "second";
  return (
    <motion.section
      className={state.live ? "orderPreview" : "orderPreview over"}
      aria-label={quote ? "Order preview from " + quote.restaurantName : "Order preview"}
      initial={{ opacity: 0, y: 14, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ type: "spring", stiffness: 300, damping: 26 }}
    >
      {quote && (
        <>
          <div className="orderPreview-head">
            <div className="orderPreview-restaurant">{quote.restaurantName}</div>
            <div className="orderPreview-meta">
              <span>
                <Clock3 /> {quote.etaMinutes} min
              </span>
              <span>
                <MapPin /> {quote.address.line}, {quote.address.city}
              </span>
            </div>
          </div>

          <div className="orderPreview-items">
            {quote.items.map((item) => (
              <div className="orderPreview-item" key={item.id}>
                <div className="orderPreview-item-name">
                  <span className="orderPreview-item-qty">{item.quantity}×</span>
                  <span>{item.name}</span>
                </div>
                <span className="orderPreview-item-price">₹{item.price * item.quantity}</span>
              </div>
            ))}
          </div>

          <div className="orderPreview-divider" />
          <div className="orderPreview-total">
            <span className="orderPreview-total-label">Total</span>
            <span className="orderPreview-total-amount">₹{quote.total}</span>
          </div>

          <div className="orderPreview-checks">
            <ShieldCheck />
            Diet &amp; allergens verified
          </div>

          {quote.warnings.length > 0 && (
            <div className="orderPreview-warnings">
              {quote.warnings.map((w) => (
                <p key={w}>
                  <AlertTriangle
                    style={{ width: 12, height: 12, display: "inline", marginRight: 4 }}
                  />
                  {w}
                </p>
              ))}
            </div>
          )}
        </>
      )}

      <div className="orderPreview-actions">
        {state.live || pressed ? (
          <>
            {second && (
              <p className="orderPreview-second">This order is above ₹2,000. Confirm again to place it.</p>
            )}
            {!!quote?.warnings.length && <small>Confirming accepts the warnings above.</small>}
            <button
              className={`orderPreview-confirm${second ? " second" : ""}`}
              disabled={busy || !state.live}
              aria-busy={pressed === "confirm"}
              onClick={actions.confirm}
            >
              {pressed === "confirm" ? <span className="spin" /> : <Sparkles style={{ width: 15, height: 15 }} />}
              {pressed === "confirm" ? "Confirming…" : (second ? "Confirm again" : "Confirm order") + " · ₹" + quote?.total}
            </button>
            <div className="orderPreview-pair">
              <button className="outline" disabled={busy || !state.live} onClick={actions.edit}>
                Edit cart
              </button>
              <button className="outline" disabled={busy || !state.live} onClick={actions.cancel}>
                {pressed === "cancel" ? "Cancelling…" : "Cancel"}
              </button>
            </div>
            {state.live && quote && <Expiry expires={quote.expires} />}
          </>
        ) : (
          <>
            <p role="status">{state.note}</p>
            {state.retry && (
              <button className="outline" disabled={busy} onClick={actions.again}>
                Preview again
              </button>
            )}
          </>
        )}
      </div>
    </motion.section>
  );
}

function Expiry({ expires }: { expires: string }) {
  const left = () => Math.max(0, Math.floor((Date.parse(expires) - Date.now()) / 1000));
  const [seconds, setSeconds] = useState(left);
  useEffect(() => {
    const timer = setInterval(() => setSeconds(Math.max(0, Math.floor((Date.parse(expires) - Date.now()) / 1000))), 1000);
    return () => clearInterval(timer);
  }, [expires]);
  const minutes = Math.floor(seconds / 60);
  return (
    <div className="orderPreview-expiry">
      Expires in {minutes > 0 && minutes + "m "}{seconds % 60}s
    </div>
  );
}
