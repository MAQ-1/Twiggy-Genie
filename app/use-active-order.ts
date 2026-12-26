import { useEffect, useEffectEvent, useState } from "react";
import type { Discovery } from "./page";
import { poll } from "./poll";
import { stream } from "./stream";

export type Order = NonNullable<Discovery>["orders"][number];
export const finished = (status: string) => ["DELIVERED", "CANCELLED"].includes(status);

/** The user's orders with live statuses, checked every few seconds while one is on its way. */
export function useActiveOrder(
  account: string | undefined,
  orders: Order[] | undefined,
  ended: (error: unknown) => boolean,
  delivered: (order: Order) => void,
) {
  const [checked, check] = useState<Record<string, string>>({});
  const all = (orders ?? []).map((order) => ({ ...order, status: checked[order.id] ?? order.status }));
  const active = all.find((order) => !finished(order.status));
  const id = active?.id;

  const arrived = useEffectEvent((status: string) => {
    if (status === "DELIVERED" && active) delivered(active);
  });
  const failed = useEffectEvent((error: unknown) => void ended(error));
  useEffect(() => {
    if (!account || !id) return;
    let stopped = false;
    const tracking = poll(async () => {
      if (document.hidden) return;
      try {
        await stream(account, { track: id }, ({ tracking }) => {
          if (stopped || !tracking) return;
          check((known) => ({ ...known, [id]: tracking.status }));
          arrived(tracking.status);
        });
      } catch (error) {
        // The next check tries again, unless the session is over.
        if (!stopped) failed(error);
      }
    }, 6000);
    void tracking.now();
    document.addEventListener("visibilitychange", tracking.now);
    return () => {
      stopped = true;
      tracking.stop();
      document.removeEventListener("visibilitychange", tracking.now);
    };
  }, [account, id]);

  return { active, last: all.find((order) => order.status === "DELIVERED") };
}
