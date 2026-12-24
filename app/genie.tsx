"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import type { z } from "zod";
import type { cart } from "../server/mcp";

type Cart = z.infer<typeof cart>;
type Update = {
  text?: string;
  error?: string;
  step?: string;
  cart?: Cart;
  confirmation?: string;
  suggestion?: string;
  settings?: boolean;
};
async function stream(input: object, receive: (event: Update) => void) {
  const response = await fetch("/api/genie", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
    signal: AbortSignal.timeout(35000),
  });
  if (!response.ok || !response.body) throw Error();
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let pending = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    const lines = (pending + value).split("\n");
    pending = lines.pop()!;
    for (const line of lines) receive(JSON.parse(line));
  }
}
export default function Genie({ reload }: { reload: () => void }) {
  const [current, setCurrent] = useState<Cart>();
  const [stale, setStale] = useState(false);
  const [busy, setBusy] = useState(false);
  const [messages, setMessages] = useState<Update[]>([]);
  const [confirmation, setConfirmation] = useState<string>();
  const [suggestion, setSuggestion] = useState<string>();
  const refresh = useRef(() => {});
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = end.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages]);
  useEffect(() => {
    let sequence = 0;
    const offline = () => {
      sequence++;
      setStale(true);
    };
    const read = () => {
      if (document.hidden) return;
      const id = ++sequence;
      void stream({ cart: true }, (event) => {
        if (id !== sequence) return;
        if (event.cart) {
          setCurrent((previous) =>
            previous && previous.revision > event.cart!.revision ? previous : event.cart,
          );
          setStale(false);
        }
        if (event.error) setStale(true);
      }).catch(() => {
        if (id === sequence) setStale(true);
      });
    };
    refresh.current = read;
    read();
    const timer = setInterval(read, 5000);
    window.addEventListener("focus", read);
    window.addEventListener("online", read);
    window.addEventListener("offline", offline);
    document.addEventListener("visibilitychange", read);
    return () => {
      sequence++;
      clearInterval(timer);
      window.removeEventListener("focus", read);
      window.removeEventListener("online", read);
      window.removeEventListener("offline", offline);
      document.removeEventListener("visibilitychange", read);
    };
  }, []);
  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const text = String(new FormData(form).get("text")).trim();
    if (!text || busy) return;
    form.reset();
    setBusy(true);
    setConfirmation(undefined);
    setSuggestion(undefined);
    setMessages((lines) => [...lines, { text: "You · " + text }]);
    try {
      await stream({ text, confirmation, suggestion }, (update) => {
        if (update.suggestion) setSuggestion(update.suggestion);
        if (update.settings) reload();
        if (update.confirmation) setConfirmation(update.confirmation);
        if (update.step || update.error || update.text) setMessages((lines) => [...lines, update]);
      });
    } catch {
      setMessages((lines) => [...lines, { error: "Connection lost. Check the cart before retrying." }]);
    } finally {
      setBusy(false);
      refresh.current();
    }
  }
  return (
    <section className="genie">
      <h1>Ask Genie</h1>
      <div className="thread" ref={end} role="log">
        <p>What would you like to eat?</p>
        {messages.map((line, i) =>
          line.step ? (
            <small key={i}>· {line.step}</small>
          ) : (
            <p key={i} role={line.error ? "alert" : undefined}>
              {line.text || line.error}
            </p>
          ),
        )}
      </div>
      <form onSubmit={send}>
        <input
          name="text"
          aria-label="Message Genie"
          placeholder="Something spicy under ₹300…"
          maxLength={400}
          required
          autoComplete="off"
        />
        <button disabled={busy}>{busy ? "Checking…" : "Send"}</button>
      </form>
      <aside aria-live="polite">
        <h2>Your cart {current && "· ₹" + current.total}</h2>
        {stale && <strong>Disconnected · cart may be out of date</strong>}
        {current ? (
          <>
            {current.restaurantName || "Your cart is empty."}
            {current.items.map((i) => (
              <div key={i.id}>
                {i.quantity} × {i.name} · ₹{i.price * i.quantity}
              </div>
            ))}
            {!!current.items.length && <small>About {current.etaMinutes} min</small>}
          </>
        ) : (
          "Checking cart…"
        )}
      </aside>
    </section>
  );
}
