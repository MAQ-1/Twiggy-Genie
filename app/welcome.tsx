"use client";

import { useState, type ReactNode } from "react";
import { ArrowRight, Bike, CookingPot, History, PackageCheck, ReceiptText, RotateCcw, ShoppingBag, X } from "lucide-react";
import { motion } from "framer-motion";
import type { Cart } from "./discovery";
import { describe, type Conversation } from "./history";
import { prompts } from "./landing";
import { pieces } from "./orders";
import { labels, stages } from "./reply";
import type { Order } from "./use-active-order";
import type { Profile } from "../server/policy";
import { greeting, keeping, type Policy } from "./greeting";

const clock = (time: number) => new Date(time).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
const ease = { duration: 0.28, ease: [0.2, 0, 0, 1] as const };

/** One compact card: an icon, two or three short lines and one button. */
function Card({ label, icon, title, action, go, disabled, close, children }: {
  label: string;
  icon: ReactNode;
  title: string;
  action: string;
  go: () => void;
  disabled?: boolean;
  close?: () => void;
  children: ReactNode;
}) {
  return (
    <motion.section
      className="nextCard"
      aria-label={label}
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={ease}
    >
      <span className="nextCard-icon">{icon}</span>
      <div className="nextCard-text">
        <h3>{title}</h3>
        {children}
      </div>
      {close && (
        <button className="icon" onClick={close} aria-label={"Dismiss " + label.toLowerCase()}>
          <X />
        </button>
      )}
      <button className="nextCard-go" disabled={disabled} onClick={go}>
        {action} <ArrowRight />
      </button>
    </motion.section>
  );
}

const icons = [ReceiptText, PackageCheck, CookingPot, Bike];
/** The order on its way. It stays above the chat until the order arrives. */
export function LiveOrder({ order, track }: { order: Order; track: () => void }) {
  const stage = Math.max(0, stages.indexOf(order.status));
  const Icon = icons[stage] ?? ReceiptText;
  return (
    <motion.section
      className="liveOrder"
      aria-label="Active order"
      initial={{ opacity: 0, height: 0 }}
      animate={{ opacity: 1, height: "auto" }}
      exit={{ opacity: 0, height: 0 }}
      transition={ease}
    >
      <div className="liveOrder-row">
        <span className="nextCard-icon"><Icon /></span>
        <div className="nextCard-text">
          <h3 role="status">{labels[stage]}</h3>
          <p>{order.name} • {order.eta} min</p>
          <p>Estimated by {clock(Date.parse(order.placed) + order.eta * 60_000)}</p>
        </div>
        <button className="nextCard-go" onClick={track}>
          Track Order <ArrowRight />
        </button>
      </div>
      <ol aria-hidden="true">
        {stages.map((name, i) => <li key={name} className={i <= stage ? "reached" : ""} />)}
      </ol>
    </motion.section>
  );
}

export type WelcomeProps = {
  account?: { profile: Profile; policy: Policy };
  /** An order on its way has its own card above, so nothing else needs one. */
  tracking: boolean;
  cart?: Cart;
  before?: Conversation;
  /** The latest delivered order, when its restaurant still delivers here. */
  last?: Order;
  ordered: boolean;
  /** Genie is working, or the cart and account are still loading. */
  sending: boolean;
  send: (text: string) => void;
  viewCart: () => void;
  restore: () => void;
  dismiss: () => void;
  again: (order: Order) => void;
};

/** A fresh start: a greeting, at most one card for what matters most, and a few ideas. */
export function Welcome({ account, tracking, cart, before, last, ordered, sending, send, viewCart, restore, dismiss, again }: WelcomeProps) {
  const [time] = useState(() => Date.now());
  const items = cart?.items.reduce((n, i) => n + i.quantity, 0) ?? 0;
  const show = tracking ? undefined : cart && items ? "cart" : before ? "before" : last ? "again" : undefined;
  const rules = account && keeping(account.policy);
  const ago = before && Math.max(1, Math.round((time - before.at) / 60_000));
  return (
    <motion.div className="welcome" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={ease}>
      <div className="reply">
        <p>
          {account
            ? greeting(new Date(time).getHours(), account.profile.city)
            : "Hi! Tell me what you’re craving, your budget or any allergies. I can compare dishes across kitchens and add them to your cart."}
        </p>
        {rules && <small>Keeping to: {rules}</small>}
      </div>

      {show === "cart" && cart && (
        <Card label="Your cart" icon={<ShoppingBag />} title={pieces(items) + " in your cart"} action="View Cart" go={viewCart}>
          <p>{cart.restaurantName}</p>
          <p>Subtotal <strong>₹{cart.total}</strong></p>
        </Card>
      )}
      {show === "before" && before && ago && (
        <Card label="Previous chat" icon={<History />} title="Continue previous chat" action="Continue" go={restore} disabled={sending} close={dismiss}>
          <p className="nextCard-about">{describe(before)}</p>
          <p>{ago < 60 ? ago + " min ago" : Math.round(ago / 60) + " hr ago"}</p>
        </Card>
      )}
      {show === "again" && last && (
        <Card label="Previous order" icon={<RotateCcw />} title={last.name} action="Order Again" go={() => again(last)} disabled={sending}>
          <p className="nextCard-about">{last.items.map((i) => i.quantity + " × " + i.name).join(", ")}</p>
          <p>₹{last.total} • {new Date(last.placed).toLocaleDateString([], { day: "numeric", month: "short" })}</p>
        </Card>
      )}

      <div className="chips lilac">
        {/* What the card above had no room for */}
        {before && show !== "before" && (
          <button disabled={sending} onClick={restore}><History /> Continue previous chat</button>
        )}
        {last && show !== "again" && (
          <button disabled={sending} onClick={() => again(last)}><RotateCcw /> Order again</button>
        )}
        {prompts.map(([label, text]) => (
          <button key={label} disabled={sending} onClick={() => send(text)}>{label}</button>
        ))}
        {ordered && !tracking && (
          <button disabled={sending} onClick={() => send("Track my latest order")}>Track my order</button>
        )}
      </div>
    </motion.div>
  );
}
