"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { SendHorizontal, X } from "lucide-react";
import { AnimatePresence, motion, MotionConfig } from "framer-motion";
import { prompts } from "./landing";
import { GenieMark } from "./ui";
import type { Activity } from "../server/genie-tools";
import { ThinkingPill } from "./genie-ui";

/**
 * The Genie button and the chat window it opens.
 *
 * Animation: the pill and the panel share `layoutId="genie-shell"`.
 * Framer Motion FLIP-animates between them — the pill shape literally
 * expands into the full chat panel (and collapses back) in one fluid motion.
 * Content inside the panel fades in with a slight delay so it doesn't
 * flash during the shape transition.
 */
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
  activities: Activity[];
  children: ReactNode;
}) {
  const thread = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const pill = useRef<HTMLButtonElement>(null);
  const dismissed = useRef(false);

  /* Scroll to bottom whenever messages update */
  useEffect(() => {
    const el = thread.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [changed, open, busy]);

  /* Focus management: into the window on open, back to pill on close */
  useEffect(() => {
    if (open)
      (matchMedia("(pointer: coarse)").matches ? thread : input).current?.focus({ preventScroll: true });
    else if (dismissed.current) pill.current?.focus({ preventScroll: true });
    dismissed.current = false;
  }, [open]);

  function close() {
    dismissed.current = true;
    toggle(false);
  }

  // Spring used for both the pill→panel and panel→pill morphs
  const spring = { type: "spring" as const, stiffness: 380, damping: 36 };

  return (
    <MotionConfig reducedMotion="user">
      <AnimatePresence mode="popLayout" initial={false}>
        {!open ? (
          /* ── Pill (closed state) ── */
          <motion.button
            key="pill"
            ref={pill}
            layoutId="genie-shell"
            layout
            className="geniePill"
            aria-expanded={false}
            onClick={() => toggle(true)}
            style={{ borderRadius: 24 }}
            transition={spring}
          >
            <GenieMark /> Ask Genie
          </motion.button>
        ) : (
          /* ── Panel (open state) ── */
          <motion.section
            key="panel"
            layoutId="genie-shell"
            layout
            className="genie open"
            aria-label="Genie food assistant"
            style={{ borderRadius: 24 }}
            transition={spring}
            onKeyDown={(e) => { if (e.key === "Escape") close(); }}
          >
            {/* Panel contents fade in after the shape finishes expanding */}
            <motion.div
              className="genieInner"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18, delay: open ? 0.15 : 0 }}
            >
              <header className="genieBar">
                <span><GenieMark /></span>
                <div className="genieTitle">
                  <h2>Genie</h2>
                  <p className={offline ? "offline" : ""}>
                    {offline ? "Disconnected" : city ? city + " kitchens" : "Food assistant"}
                  </p>
                </div>
                <button className="icon" onClick={close} aria-label="Close Genie">
                  <X />
                </button>
              </header>

              <div className="genieBody">
                <div
                  className="thread"
                  ref={thread}
                  role="log"
                  aria-label="Conversation with Genie"
                  tabIndex={0}
                >
                  {empty && (
                    <div>
                      <div className="reply">
                        <p>
                          Hi! Tell me what you&apos;re craving, your budget or any allergies.
                          I can compare dishes across kitchens and add them to your cart.
                        </p>
                      </div>
                      <div className="chips lilac" style={{ marginTop: 10 }}>
                        {[...prompts, ["Track my order", "Track my latest order"]].map(([label, text]) => (
                          <button key={label} disabled={sending} onClick={() => send(text)}>
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {children}

                  <AnimatePresence>
                    {busy && <ThinkingPill key="thinking" activities={activities} />}
                  </AnimatePresence>
                </div>

                {!empty && <div className="chips quick">{quick}</div>}

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    send(draft);
                  }}
                >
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
              </div>
            </motion.div>
          </motion.section>
        )}
      </AnimatePresence>
    </MotionConfig>
  );
}
