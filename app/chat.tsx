import { useEffect, useRef, type ReactNode } from "react";
import { SendHorizontal, Sparkles, X } from "lucide-react";
import { prompts } from "./landing";
import { GenieMark } from "./ui";

// The floating button and chat window. Messages live in the parent, so they survive closing and navigation.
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
  children,
}: {
  open: boolean;
  toggle: (open: boolean) => void;
  city?: string;
  offline: boolean;
  busy: boolean;
  // Also true while the page loads, when a message can't be sent yet.
  sending: boolean;
  empty: boolean;
  draft: string;
  setDraft: (text: string) => void;
  send: (text: string) => void;
  quick: ReactNode;
  // Scroll to the newest message when this changes.
  changed: unknown;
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
  if (!open)
    return (
      <button className="genieButton" ref={trigger} onClick={() => toggle(true)} aria-label="Open Genie food assistant">
        <GenieMark />
        Ask Genie
      </button>
    );
  return (
    <section
      className="genieWindow"
      aria-label="Genie food assistant"
      onKeyDown={(e) => {
        if (e.key === "Escape") toggle(false);
      }}
    >
      <header>
        <span>
          <Sparkles />
        </span>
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
      <div className="thread" ref={thread} role="log" aria-label="Conversation with Genie" tabIndex={0}>
        {empty && (
          <>
            <div className="reply">
              <p>
                Hi! Tell me what you’re craving, your budget or any allergies. I can compare dishes across kitchens and
                add them to your cart.
              </p>
            </div>
            <div className="chips lilac">
              {[...prompts, ["Track my latest order", "Track my latest order"]].map(([label, text]) => (
                <button key={label} disabled={sending} onClick={() => send(text)}>
                  {label}
                </button>
              ))}
            </div>
          </>
        )}
        {children}
        {busy && (
          <p className="typing" role="status">
            <i />
            <i />
            <i /> Genie is checking…
          </p>
        )}
      </div>
      {!empty && <div className="chips lilac quick">{quick}</div>}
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
          placeholder="Ask for dishes, budgets or tracking…"
        />
        <button aria-label="Send" disabled={sending}>
          <SendHorizontal />
        </button>
      </form>
    </section>
  );
}
