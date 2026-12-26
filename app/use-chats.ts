import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import { blank, deliver, follow, listen, load, read, resume, save, type Chats, type Conversation } from "./history";
import type { Update } from "./stream";

/**
 * The chat on screen and the earlier one to go back to, kept in this browser across reloads and tabs.
 * `busy` says a reply is on its way, when nothing may swap the chat underneath it.
 */
export function useChats(account: string | undefined, open: boolean, busy: () => boolean, started: () => void) {
  const [chats, set] = useState<Chats>(() => (account ? load(account) : { now: blank() }));
  // Another tab logged out or changed account, so this one must not write its chat back.
  const ended = useRef(false);

  useEffect(() => {
    if (account && !ended.current) save(account, chats);
  }, [account, chats]);

  // Starts afresh after ten minutes away. Returns the chat a message sent now belongs to.
  function arrive(): Conversation {
    const next = busy() ? chats : resume(chats);
    if (next !== chats) {
      set(next);
      if (next.now.id !== chats.now.id) started();
    }
    return next.now;
  }
  // The ten minutes count from when the chat was last on screen, not from its last message.
  function leave() {
    if (!chats.now.lines.length) return;
    const at = Date.now();
    const seen = (all: Chats) => ({ ...all, now: { ...all.now, at } });
    set(seen);
    // The page may be closing, so don't wait for the next render.
    if (account && !ended.current) save(account, seen(chats));
  }

  const shown = useEffectEvent(() => {
    if (!open) return;
    if (document.hidden) leave();
    else arrive();
  });
  const closing = useEffectEvent(() => {
    if (open && !document.hidden) leave();
  });
  const synced = useEffectEvent(() => {
    if (!account) return;
    const other = read(account);
    if (!other) ended.current = true;
    else if (!busy()) set((all) => follow(all.now, other));
  });
  useEffect(() => {
    const visibility = () => shown();
    const hide = () => closing();
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("pagehide", hide);
    const stop = listen(() => synced());
    return () => {
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("pagehide", hide);
      stop();
    };
  }, []);

  const change = useCallback((edit: (lines: Update[]) => Update[]) => {
    const at = Date.now();
    set((all) => ({ ...all, now: { ...all.now, at, lines: edit(all.now.lines) } }));
  }, []);
  const suggest = useCallback((suggestion?: string) => {
    set((all) => ({ ...all, now: { ...all.now, suggestion } }));
  }, []);

  const delivered = useCallback((order: { id: string; name: string }, watched: boolean) => {
    set((all) => deliver(all, order, watched));
  }, []);

  return {
    ...chats,
    arrive,
    leave,
    change,
    suggest,
    delivered,
    /** Goes back to the earlier chat. Any preview in it needs a fresh one before ordering. */
    restore() {
      if (busy() || !chats.before) return;
      set({ now: { ...chats.before, at: Date.now() } });
      started();
    },
    dismiss: () => set((all) => ({ now: all.now })),
    /** The user asked Genie to forget, so nothing older than its answer stays. */
    forget: (lines: Update[]) => set({ now: blank(lines) }),
  };
}
