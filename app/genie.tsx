"use client";
import { Reply } from "./reply";
import { GenieMark, Icon, Panel } from "./ui";
import { Inspiration, Menus, type Venues } from "./discovery";
import { useEffect, useRef, useState } from "react";
import type { z } from "zod";
import type { cart } from "../server/mcp";

type Cart = z.infer<typeof cart>;
type Update = {
  mine?: boolean;
  time?: number;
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
export default function Genie({ reload, open, city, menus, refreshMenus, draft, setDraft }: {
  reload: () => void; open: (signup?: boolean) => void; city?: string;
  menus?: Venues; refreshMenus: () => void; draft: string; setDraft: (text: string) => void;
}) {
  const [exploring, setExploring] = useState(true);
  const [panel, setPanel] = useState<"menus" | "cart">();
  const input = useRef<HTMLInputElement>(null);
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
    if (!city) return;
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
  }, [city]);

  async function send(text: string) {
    if (!text.trim() || busy) return;
    setPanel(undefined);
    if (!city) {
      if (!draft) setDraft(text);
      open();
      return;
    }
    if (text === draft) setDraft("");
    setExploring(false);
    window.scrollTo(0, 0);
    setBusy(true);
    setConfirmation(undefined);
    setSuggestion(undefined);
    setMessages((lines) => [...lines, { text, mine: true }]);
    try {
      await stream({ text, confirmation, suggestion }, (update) => {
        if (update.suggestion) setSuggestion(update.suggestion);
        if (update.settings) reload();
        if (update.confirmation) setConfirmation(update.confirmation);
        if (update.step || update.error || update.text) {
          const message = { ...update, time: Date.now() };
          setMessages((lines) => [...lines, message]);
        }
      });
    } catch {
      setMessages((lines) => [...lines, { error: "Connection lost. Check the cart before retrying." }]);
    } finally {
      setBusy(false);
      refresh.current();
    }
  }
  const chatting = !exploring;
  function toggleView() {
    setExploring(!exploring);
    if (exploring) requestAnimationFrame(() => {
      if (end.current) end.current.scrollTop = end.current.scrollHeight;
    });
  }
  const close = () => setPanel(undefined);
  function browse() {
    if (!city) return open();
    refreshMenus();
    setPanel("menus");
  }
  const composer = <form className="composer" onSubmit={event => { event.preventDefault(); void send(draft); }}>
    <input name="text" ref={input} value={draft} onChange={e=>setDraft(e.target.value)}
      aria-label="Message Genie" placeholder={chatting ? "Message Genie…" : "Try “Find me a spicy dosa”…"}
      maxLength={400} required autoComplete="off"/>
    <div className="row">
      <button type="button" className="plain" onClick={()=>open()}><Icon name="sliders"/>Preferences</button>
      <button className="send" disabled={busy} aria-label="Send">{busy ? "…" : <Icon name="send"/>}</button>
    </div>
  </form>;
  const cart = <aside aria-live="polite">
    {stale && <p role="alert">Disconnected · cart may be out of date</p>}
    {current ? <>
      <h3>{current.restaurantName || "Your cart is empty."}</h3>
      {current.items.map(i => <div key={i.id} className="row dish">
        <span>{i.quantity} × {i.name}</span><strong>₹{i.price * i.quantity}</strong>
      </div>)}
      {current.items.length > 0 ? <>
        <div className="row"><strong>Total</strong><strong>₹{current.total}</strong></div>
        <p>{current.etaMinutes} min · {current.address.line}, {current.address.city}</p>
        {current.warnings.map(w=><p role="alert" key={w}>{w}</p>)}
        <button disabled={busy || stale} onClick={()=>send("preview")}>Review order</button>
        <button className="link" disabled={busy || stale} onClick={()=>{
          if (window.confirm("Remove " + current.items.at(-1)?.name + " from your cart?")) void send("remove the last one");
        }}>Remove last item</button>
        <button className="link" disabled={busy} onClick={()=>{
          close();
          if (!draft) setDraft("Change the quantity of ");
          requestAnimationFrame(()=>input.current?.focus());
        }}>Edit with Genie</button>
      </> : <button onClick={browse}>Browse restaurants</button>}
    </> : "Checking cart…"}
  </aside>;
  return <>
    <a href="#main" className="skip">Skip to Genie</a>
    <header><div className="wrap row">
      <button className="brand" aria-label="Explore cuisines" onClick={()=>setExploring(true)}><GenieMark/>Twiggy Genie</button>
      <nav>
        {city && <button className="plain location" onClick={()=>open()}><Icon name="pin"/>{city}</button>}
        <button className="plain" aria-label="Restaurants" disabled={busy} onClick={browse}><Icon name="menu"/><span>Restaurants</span></button>
        {city ? <>
          <button className="plain" aria-label="Track order" disabled={busy} onClick={()=>send("Track order")}><Icon name="clock"/><span>Track order</span></button>
          <button className="dark" aria-label="Cart" title="Open cart" onClick={()=>setPanel("cart")}><Icon name="bag"/>{stale ? "!" : current ? "₹"+current.total : "…"}</button>
          <button className="plain" aria-label="Your profile" onClick={()=>open()}><Icon name="person"/></button>
        </> : <>
          <button className="plain" onClick={()=>open()}>Log in</button>
          <button className="dark" onClick={()=>open(true)}>Sign up</button>
        </>}
      </nav>
    </div></header>
    <main id="main" className={"genie wrap" + (chatting ? " chatting" : "")}>
      {!chatting ? <>
        <section className="intro">
          <GenieMark/>
          <h1>What are you craving?</h1>
          <p>I’m Genie, your food assistant. Tell me what you’re in the mood for.</p>
          {composer}
          {messages.length > 0 && <button className="link" onClick={toggleView}>Return to chat <Icon name="arrow"/></button>}
          <div className="prompts">
            <button className="outline" onClick={()=>send("Suggest something spicy")}><Icon name="flame"/>Spicy</button>
            <button className="outline" onClick={()=>send("Suggest a healthy meal")}><Icon name="leaf"/>Healthy</button>
            <button className="outline" onClick={()=>send("Suggest a meal under 30 minutes")}><Icon name="clock"/>Under 30 min</button>
          </div>
        </section>
        <Inspiration ask={send}/>
      </> : <>
        <div className="conversation">
          <div className="thread" ref={end} role="log" aria-label="Conversation with Genie">
            <h1><GenieMark/>Ask Genie</h1>
            {messages.map((line,i)=> line.step ? <small key={i}>{line.step}</small> :
              <div key={i} className={line.mine ? "mine" : line.suggestion || line.confirmation ? "offer" : "reply"}>
                {line.mine ? <p>{line.text}</p> : line.error ? <p role="alert">{line.error}</p> :
                  <Reply text={line.text ?? ""} offer={line.suggestion} review={line.confirmation} time={line.time}/>}
                {line.suggestion && suggestion === line.suggestion && line.text?.includes("Reply “yes”") &&
                  <button disabled={busy} onClick={()=>send("add it")}>Add to cart</button>}
                {line.confirmation && confirmation === line.confirmation && <>
                  <button disabled={busy} onClick={()=>send("yes")}>Confirm and accept warnings</button>
                  <button className="link" disabled={busy} onClick={()=>send("no")}>Decline</button>
                </>}
                {i === messages.length - 1 && !line.mine && (line.text?.startsWith("Order placed · ") ||
                  /^[a-f0-9-]{36} · (PLACED|ACCEPTED|PREPARING|OUT_FOR_DELIVERY)$/.test(line.text ?? "")) &&
                  <button disabled={busy} onClick={()=>send("Track order")}>{line.text?.startsWith("Order placed") ? "Track order" : "Refresh status"}</button>}
              </div>)}
            {busy && <small>Genie is checking…</small>}
          </div>
          {composer}
        </div>
        <section className="side"><h2>Your cart</h2>{cart}</section>
      </>}
    </main>
    {panel && <Panel title={panel === "cart" ? "Your cart" : "Restaurants in " + city} close={close}>
      {panel === "cart" ? cart : <Menus menus={menus} ask={send} retry={refreshMenus}/>}
    </Panel>}
  </>;
}
