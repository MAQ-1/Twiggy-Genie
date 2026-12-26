"use client";

/**
 * Rich UI components used exclusively inside the Genie chat window.
 * Kept separate from orders.tsx / reply.tsx to avoid mixing concerns.
 */

import { useEffect, useState } from "react";
import {
  CheckCircle2, ChevronDown, Clock3, MapPin, ShieldCheck, AlertTriangle, Sparkles,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import type { Review } from "./orders";
import type { Activity } from "../server/genie-tools";
import { diet } from "./discovery";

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

/* ─── Completed activity log ─────────────────────────── */

export function ActivityLog({ activities }: { activities: Activity[] }) {
  const done = activities.filter((a) => a.state === "Completed");
  if (!done.length) return null;
  return (
    <motion.details
      className="activityLog"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.3 }}
    >
      <summary>
        <CheckCircle2 />
        {done.length} step{done.length > 1 ? "s" : ""} completed
        <ChevronDown style={{ width: 11, height: 11, marginLeft: 2 }} />
      </summary>
      <div>
        {done.map((a, i) => (
          <small key={i} style={{ display: "flex", gap: 4, alignItems: "center", color: "var(--secondary)" }}>
            <CheckCircle2 style={{ width: 10, height: 10, color: "var(--veg)", flexShrink: 0 }} />
            {a.label}
            {a.duration !== undefined && (
              <span style={{ marginLeft: "auto", opacity: 0.6 }}>{a.duration}ms</span>
            )}
          </small>
        ))}
      </div>
    </motion.details>
  );
}

/* ─── Order preview card (in-chat) ──────────────────── */

export function OrderPreviewCard({
  quote,
  busy,
  onConfirm,
  onDecline,
}: {
  quote: Review;
  busy: boolean;
  onConfirm: () => void;
  onDecline: () => void;
}) {
  const [expired, setExpired] = useState(false);
  const [secsLeft, setSecsLeft] = useState(() =>
    Math.max(0, Math.floor((Date.parse(quote.expires) - Date.now()) / 1000)),
  );

  useEffect(() => {
    const t = setInterval(() => {
      const remaining = Math.max(0, Math.floor((Date.parse(quote.expires) - Date.now()) / 1000));
      setSecsLeft(remaining);
      if (remaining === 0) setExpired(true);
    }, 1000);
    return () => clearInterval(t);
  }, [quote.expires]);

  const mins = Math.floor(secsLeft / 60);
  const secs = secsLeft % 60;
  const expiryStr = expired
    ? "Expired"
    : mins > 0
    ? `Expires in ${mins}m ${secs}s`
    : `Expires in ${secs}s`;

  if (expired) {
    return (
      <motion.div
        className="orderPreview"
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
      >
        <div className="orderPreview-expired">
          <p role="alert" style={{ color: "var(--error)", fontWeight: 600, fontSize: 13 }}>
            This preview expired. Ask Genie to try again.
          </p>
        </div>
      </motion.div>
    );
  }

  return (
    <motion.div
      className="orderPreview"
      initial={{ opacity: 0, y: 14, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ type: "spring", stiffness: 300, damping: 26 }}
    >
      {/* Header */}
      <div className="orderPreview-head">
        <div className="orderPreview-restaurant">{quote.restaurantName}</div>
        <div className="orderPreview-meta">
          <span>
            <Clock3 /> {quote.etaMinutes} min
          </span>
          <span>
            <MapPin /> {quote.address.city}
          </span>
        </div>
      </div>

      {/* Items */}
      <div className="orderPreview-items">
        {quote.items.map((item) => (
          <div className="orderPreview-item" key={item.id}>
            <div className="orderPreview-item-name">
              <span className="orderPreview-item-qty">{item.quantity}×</span>
              <span
                style={{
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
              >
                {item.name}
              </span>
            </div>
            <span className="orderPreview-item-price">₹{item.price * item.quantity}</span>
          </div>
        ))}
      </div>

      {/* Total */}
      <div className="orderPreview-divider" />
      <div className="orderPreview-total">
        <span className="orderPreview-total-label">Total</span>
        <span className="orderPreview-total-amount">₹{quote.total}</span>
      </div>

      {/* Safety check badge */}
      <div className="orderPreview-checks">
        <ShieldCheck />
        Diet &amp; allergens verified
      </div>

      {/* Warnings */}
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

      {/* Actions */}
      <div className="orderPreview-actions">
        {quote.stage === "second" && (
          <p
            style={{
              fontSize: 12,
              fontWeight: 700,
              color: "#7c3aed",
              textAlign: "center",
              margin: 0,
            }}
          >
            Order above ₹2,000 — confirm again to place
          </p>
        )}
        <motion.button
          className={`orderPreview-confirm${quote.stage === "second" ? " second" : ""}`}
          disabled={busy}
          onClick={onConfirm}
          whileTap={{ scale: 0.97 }}
          whileHover={{ scale: 1.01 }}
          transition={{ type: "spring", stiffness: 400, damping: 20 }}
        >
          <Sparkles style={{ width: 15, height: 15 }} />
          {busy
            ? "Placing order…"
            : quote.stage === "second"
            ? `Confirm again · ₹${quote.total}`
            : `Confirm order · ₹${quote.total}`}
        </motion.button>
        <button className="orderPreview-decline" disabled={busy} onClick={onDecline}>
          Decline
        </button>
        <div className="orderPreview-expiry">{expiryStr}</div>
      </div>
    </motion.div>
  );
}
