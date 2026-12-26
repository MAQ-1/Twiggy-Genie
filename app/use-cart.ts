import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import type { Cart } from "./discovery";
import { poll } from "./poll";
import { stream } from "./stream";
import { later } from "./sync";

export function useCart(account: { id: string; version: number } | undefined, ended: (e: unknown) => boolean) {
  const [current, setCurrent] = useState<Cart>();
  const [stale, setStale] = useState(false);
  const [waiting, setWaiting] = useState<string>();
  const [newest, setNewest] = useState<string>();
  const now = useRef(() => {});
  const failed = useEffectEvent((error: unknown) => {
    if (!ended(error)) setStale(true);
  });
  const update = useCallback((next: Cart) => {
    setCurrent((previous) => later(previous, next));
    setStale(false);
  }, []);
  const { id, version } = account ?? {};
  useEffect(() => {
    if (!id) return;
    let stopped = false;
    let disconnected = false;
    const cart = poll(async () => {
      if (document.hidden) return;
      try {
        await stream(id, { cart: true }, (event) => {
          if (stopped || disconnected) return;
          if (event.cart) {
            update(event.cart);
            setWaiting(event.waiting ?? undefined);
            setNewest(event.newest ?? undefined);
          }
          if (event.error) setStale(true);
        });
      } catch (error) {
        if (!stopped) failed(error);
      }
    }, 5000);
    const offline = () => {
      disconnected = true;
      setStale(true);
    };
    const online = () => {
      disconnected = false;
      void cart.now();
    };
    now.current = cart.now;
    void cart.now();
    window.addEventListener("focus", cart.now);
    window.addEventListener("online", online);
    window.addEventListener("offline", offline);
    document.addEventListener("visibilitychange", cart.now);
    return () => {
      stopped = true;
      cart.stop();
      window.removeEventListener("focus", cart.now);
      window.removeEventListener("online", online);
      window.removeEventListener("offline", offline);
      document.removeEventListener("visibilitychange", cart.now);
    };
  }, [id, version, update]);
  const refresh = useCallback(() => now.current(), []);
  return { current, stale, waiting, newest, update, refresh };
}
