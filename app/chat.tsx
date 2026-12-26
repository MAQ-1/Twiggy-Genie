"use client";

import { useEffect, useRef, type ReactNode, type RefObject } from "react";
import { Mic, SendHorizontal, Square, X } from "lucide-react";
import { AnimatePresence, motion, MotionConfig, useIsPresent } from "framer-motion";
import { GenieMark } from "./ui";
import type { Activity } from "../server/genie-tools";
import { ThinkingPill } from "./genie-ui";
import { useVoice } from "./use-voice";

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
  welcome,
  pinned,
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
  /** Shown in place of messages when the chat has none. */
  welcome?: ReactNode;
  /** Stays above the messages. */
  pinned?: ReactNode;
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

  /* Scroll to bottom whenever messages update. A welcome screen starts at the top. */
  const empty = !!welcome;
  useEffect(() => {
    const el = thread.current;
    if (el) el.scrollTop = empty ? 0 : el.scrollHeight;
  }, [changed, open, busy, empty]);

  /* When a card or keyboard takes room from the messages, keep the newest ones in view */
  useEffect(() => {
    const el = thread.current;
    if (!el || empty) return;
    let height = el.clientHeight;
    const watch = new ResizeObserver(() => {
      // Only when room is lost. With more room the newest are already in view, and moving would stop a scroll to them.
      if (el.clientHeight < height) el.scrollBy({ top: height - el.clientHeight, behavior: "instant" });
      height = el.clientHeight;
    });
    watch.observe(el);
    return () => watch.disconnect();
  }, [open, empty]);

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
                <AnimatePresence initial={false}>{pinned}</AnimatePresence>
                <div
                  className="thread"
                  ref={thread}
                  role="log"
                  aria-label="Conversation with Genie"
                  tabIndex={0}
                >
                  {welcome}
                  {children}

                  <AnimatePresence>
                    {busy && <ThinkingPill key="thinking" activities={activities} />}
                  </AnimatePresence>
                </div>

                {!empty && <div className="chips quick">{quick}</div>}

                <Composer input={input} draft={draft} setDraft={setDraft} send={send} sending={sending} />
              </div>
            </motion.div>
          </motion.section>
        )}
      </AnimatePresence>
    </MotionConfig>
  );
}

/** The message box, typed or spoken. */
function Composer({
  input,
  draft,
  setDraft,
  send,
  sending,
}: {
  input: RefObject<HTMLInputElement | null>;
  draft: string;
  setDraft: (text: string) => void;
  send: (text: string) => void;
  sending: boolean;
}) {
  // The window stays mounted while it animates away, so closing has to stop the microphone itself.
  const closing = !useIsPresent();
  const voice = useVoice(sending || closing, send);
  const on = voice.state !== "off";
  return (
    <>
      <p className="voiceNote" role="status">
        {voice.state === "starting"
          ? "Allow the microphone if your browser asks."
          : on
          ? "Listening. Sends when you stop talking."
          : voice.note}
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (on) voice.finish();
          else send(draft);
        }}
      >
        {/* Speech is shown here without touching a half-typed message. */}
        <input
          ref={input}
          aria-label="Message Genie"
          name="text"
          value={on ? voice.heard : draft}
          readOnly={on}
          onChange={(e) => {
            voice.clear();
            setDraft(e.target.value);
          }}
          maxLength={400}
          autoComplete="off"
          required
          placeholder={on ? "Listening…" : "What are you craving?"}
        />
        {voice.supported && (
          <button
            type="button"
            className={on ? "genieMic on" : "genieMic"}
            aria-label={on ? "Stop without sending" : "Speak to Genie"}
            title={on ? "Stop without sending" : "Speak to Genie"}
            disabled={sending}
            onClick={on ? voice.cancel : voice.start}
          >
            {on ? <Square /> : <Mic />}
          </button>
        )}
        <button className="genieSend" aria-label={on ? "Send what I said" : "Send"} disabled={sending}>
          <SendHorizontal style={{ width: 17, height: 17 }} />
        </button>
      </form>
    </>
  );
}
