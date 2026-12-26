"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { SendHorizontal, Sparkles, X } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { prompts } from "./landing";
import { GenieMark } from "./ui";
import type { Activity } from "../server/genie-tools";
import { ThinkingPill } from "./genie-ui";

export function Chat({
  open,
  toggle,
  city,
  offline,
  busy,
  sending,
  empty,
  draft,
  setDraft,
  send,
  quick,
  changed,
  activities,
  children,
}: {
  open: boolean;
  toggle: (open: boolean) => void;
  city?: string;
  offline: boolean;
  busy: boolean;
  sending: boolean;
  empty: boolean;
  draft: string;
  setDraft: (text: string) => void;
  send: (text: string) => void;
  quick: ReactNode;
  changed: unknown;
  /** Live activities from the current streaming turn. */
  activities: Activity[];
  children: ReactNode;
}) {
  const thread = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const was = useRef(open);

  useEffect(() => {
    if (was.current === open) return;
    was.current = open;
    (open ? input : trigger).current?.focus();
  }, [open]);

  useEffect(() => {
    const el = thread.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [changed, open, busy]);

  return (
    <AnimatePresence mode="wait">
      {!open ? (
        /* ── Floating trigger button ── */
        <motion.button
          key="trigger"
          className="genieButton"
          ref={trigger}
          onClick={() => toggle(true)}
          aria-label="Open Genie food assistant"
          initial={{ opacity: 0, y: 32, scale: 0.75 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 24, scale: 0.8 }}
          transition={{ type: "spring", stiffness: 300, damping: 24 }}
          whileHover={{ scale: 1.06, y: -2 }}
          whileTap={{ scale: 0.94 }}
        >
          <GenieMark />
          Ask Genie
        </motion.button>
      ) : (
        /* ── Chat window ── */
        <motion.section
          key="window"
          className="genieWindow"
          aria-label="Genie food assistant"
          initial={{ opacity: 0, y: 40, scale: 0.88, originX: 1, originY: 1 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 32, scale: 0.9 }}
          transition={{ type: "spring", stiffness: 260, damping: 26 }}
          onKeyDown={(e) => { if (e.key === "Escape") toggle(false); }}
        >
          {/* Header */}
          <header>
            <span aria-hidden="true"><Sparkles style={{ width: 16, height: 16 }} /></span>
            <div>
              <h2>Genie</h2>
              <p className={offline ? "offline" : ""}>
                {offline ? "Disconnected" : city ? city + " kitchens" : "Food assistant"}
              </p>
            </div>
            <button className="icon" onClick={() => toggle(false)} aria-label="Close Genie">
              <X />
            </button>
          </header>

          {/* Thread */}
          <div
            className="thread"
            ref={thread}
            role="log"
            aria-label="Conversation with Genie"
            tabIndex={0}
          >
            <AnimatePresence initial={false}>
              {empty && (
                <motion.div
                  key="welcome"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.38, ease: [0.2, 0, 0, 1] }}
                >
                  <div className="reply">
                    <p>
                      Hi! Tell me what you&apos;re craving, your budget or any allergies. I can compare
                      dishes across kitchens and add them to your cart.
                    </p>
                  </div>
                  <div className="chips lilac" style={{ marginTop: 10 }}>
                    {[...prompts, ["Track my order", "Track my latest order"]].map(([label, text]) => (
                      <button key={label} disabled={sending} onClick={() => send(text)}>
                        {label}
                      </button>
                    ))}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {children}

            {/* Thinking pill — only while busy */}
            <AnimatePresence>
              {busy && (
                <ThinkingPill key="thinking" activities={activities} />
              )}
            </AnimatePresence>
          </div>

          {/* Quick replies */}
          {!empty && <div className="chips quick">{quick}</div>}

          {/* Input */}
          <form onSubmit={(e) => { e.preventDefault(); send(draft); }}>
            <input
              ref={input}
              aria-label="Message Genie"
              name="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              maxLength={400}
              autoComplete="off"
              required
              placeholder="What are you craving?"
            />
            <button className="genieSend" aria-label="Send" disabled={sending}>
              <SendHorizontal style={{ width: 17, height: 17 }} />
            </button>
          </form>
        </motion.section>
      )}
    </AnimatePresence>
  );
}
