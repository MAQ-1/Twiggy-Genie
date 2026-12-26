"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { SendHorizontal, X } from "lucide-react";
import { AnimatePresence } from "framer-motion";
import { prompts } from "./landing";
import { GenieMark } from "./ui";
import type { Activity } from "../server/genie-tools";
import { ThinkingPill } from "./genie-ui";

/**
 * The Genie pill and the chat window are the same element. Toggling `open` only
 * swaps a class. The growth, the title bar and the reveal live in globals.css
 * under "Genie". Nothing unmounts, so it can reverse midway.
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

  /* The input is focused on open. The pill gets focus back only when the user closes the chat. */
  useEffect(() => {
    if (open) input.current?.focus({ preventScroll: true });
    else if (dismissed.current) pill.current?.focus({ preventScroll: true });
    dismissed.current = false;
  }, [open]);

  function close() {
    dismissed.current = true;
    toggle(false);
  }

  return (
    <section
      className={open ? "genie open" : "genie"}
      aria-label="Genie food assistant"
      onKeyDown={(e) => { if (open && e.key === "Escape") close(); }}
    >
      <button
        ref={pill}
        className="genieOpen"
        aria-label="Ask Genie"
        aria-expanded={open}
        onClick={() => toggle(true)}
      />

      <header className="genieBar">
        <span><GenieMark /></span>
        <div className="genieTitle" aria-hidden={!open}>
          <h2><span aria-hidden="true">Ask&nbsp;</span>Genie</h2>
          <p className={offline ? "offline" : ""}>
            {offline ? "Disconnected" : city ? city + " kitchens" : "Food assistant"}
          </p>
        </div>
        <button className="icon" onClick={close} aria-label="Close Genie">
          <X />
        </button>
      </header>

      <div className="genieBody" inert={!open}>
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
    </section>
  );
}
