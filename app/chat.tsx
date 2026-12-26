"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { SendHorizontal, Sparkles, X } from "lucide-react";
import { motion, AnimatePresence, LayoutGroup } from "framer-motion";
import { prompts } from "./landing";
import { GenieMark } from "./ui";
import type { Activity } from "../server/genie-tools";
import { ThinkingPill } from "./genie-ui";

/**
 * The morph animation works like this:
 *
 * Both the pill-button and the chat window share layoutId="genie-shell".
 * When one enters and the other exits, Framer Motion's FLIP engine smoothly
 * morphs the shared outer container — border-radius, size, position — in one
 * continuous movement. The inner content (label vs chat UI) fades independently
 * so there's no stretching.
 *
 * Key rules followed (from motion.dev docs):
 *   • layoutId on the outer shell only — no AnimatePresence mode="wait" on the
 *     wrapper, that would destroy the FLIP timing.
 *   • border-radius via style prop so Motion can scale-correct it.
 *   • Inner children get layout="position" to avoid distortion.
 *   • The shell's transition is set on the ENTERING element (the window) to
 *     control the open speed; the button's transition controls close speed.
 */

const SHELL_SPRING_OPEN  = { type: "spring" as const, stiffness: 280, damping: 30, mass: 1 };
const SHELL_SPRING_CLOSE = { type: "spring" as const, stiffness: 350, damping: 36, mass: 0.8 };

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
  const inputRef = useRef<HTMLInputElement>(null);

  /* Scroll to bottom whenever messages update */
  useEffect(() => {
    const el = thread.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [changed, open, busy]);

  /* Focus management on open/close */
  useEffect(() => {
    if (open) {
      // slight delay so the layout morph has started before we focus
      const t = setTimeout(() => inputRef.current?.focus(), 160);
      return () => clearTimeout(t);
    }
  }, [open]);

  return (
    // LayoutGroup keeps the two layoutId twins in the same measurement context
    <LayoutGroup id="genie">
      <AnimatePresence>
        {!open && (
          /* ─────────────────────────────────────────────────────
             PILL BUTTON
             The outer motion.div is the shared shell (layoutId).
             The inner content fades out independently.
          ───────────────────────────────────────────────────── */
          <motion.div
            key="pill"
            layoutId="genie-shell"
            className="genieButton"
            role="button"
            tabIndex={0}
            aria-label="Open Genie food assistant"
            onClick={() => toggle(true)}
            onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") toggle(true); }}
            /* Shell morphs from window → pill on close */
            transition={SHELL_SPRING_CLOSE}
            style={{ borderRadius: 999, cursor: "pointer" }}
            /* Pill-only hover / tap — only active when it IS a pill */
            whileHover={{ scale: 1.06, y: -3,
              boxShadow: "0 16px 48px rgb(61 92 63 / 36%)" }}
            whileTap={{ scale: 0.93 }}
          >
            {/* Inner label fades independently */}
            <motion.span
              className="geniePillInner"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1, transition: { delay: 0.18, duration: 0.22 } }}
              exit={{ opacity: 0, transition: { duration: 0.1 } }}
              layout="position"
            >
              <GenieMark />
              Ask Genie
            </motion.span>
          </motion.div>
        )}

        {open && (
          /* ─────────────────────────────────────────────────────
             CHAT WINDOW
             Same layoutId — morphs from pill position/size.
          ───────────────────────────────────────────────────── */
          <motion.section
            key="window"
            layoutId="genie-shell"
            className="genieWindow"
            aria-label="Genie food assistant"
            /* Window transition controls the OPEN speed */
            transition={SHELL_SPRING_OPEN}
            style={{ borderRadius: 24 }}
            onKeyDown={(e) => { if (e.key === "Escape") toggle(false); }}
          >
            {/* Everything inside fades in AFTER the morph starts */}
            <motion.div
              className="genieWindowInner"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1, transition: { delay: 0.14, duration: 0.28 } }}
              exit={{ opacity: 0, transition: { duration: 0.1 } }}
              style={{ display: "contents" }}
            >
              {/* ── Header ── */}
              <header>
                <motion.span aria-hidden="true" layout="position">
                  <Sparkles style={{ width: 16, height: 16 }} />
                </motion.span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <h2>Genie</h2>
                  <p className={offline ? "offline" : ""}>
                    {offline
                      ? "Disconnected"
                      : city
                      ? city + " kitchens"
                      : "Food assistant"}
                  </p>
                </div>
                <button
                  className="icon"
                  onClick={() => toggle(false)}
                  aria-label="Close Genie"
                >
                  <X />
                </button>
              </header>

              {/* ── Thread ── */}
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
                      initial={{ opacity: 0, y: 12 }}
                      animate={{ opacity: 1, y: 0,
                        transition: { delay: 0.26, duration: 0.36 } }}
                      exit={{ opacity: 0 }}
                    >
                      <div className="reply">
                        <p>
                          Hi! Tell me what you&apos;re craving, your budget or any allergies.
                          I can compare dishes across kitchens and add them to your cart.
                        </p>
                      </div>
                      <div className="chips lilac" style={{ marginTop: 10 }}>
                        {[...prompts, ["Track my order", "Track my latest order"]].map(
                          ([label, text]) => (
                            <button
                              key={label}
                              disabled={sending}
                              onClick={() => send(text)}
                            >
                              {label}
                            </button>
                          ),
                        )}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>

                {children}

                <AnimatePresence>
                  {busy && <ThinkingPill key="thinking" activities={activities} />}
                </AnimatePresence>
              </div>

              {/* ── Quick replies ── */}
              {!empty && <div className="chips quick">{quick}</div>}

              {/* ── Input ── */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  send(draft);
                }}
              >
                <input
                  ref={inputRef}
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
            </motion.div>
          </motion.section>
        )}
      </AnimatePresence>
    </LayoutGroup>
  );
}
