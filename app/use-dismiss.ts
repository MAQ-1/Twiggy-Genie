import { useEffect, useEffectEvent, type RefObject } from "react";

/** Closes a menu when the user presses or tabs outside it. */
export function useDismiss(box: RefObject<HTMLElement | null>, open: boolean, close: () => void) {
  const outside = useEffectEvent((event: Event) => {
    if (!box.current?.contains(event.target as Node)) close();
  });
  useEffect(() => {
    if (!open) return;
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
    };
  }, [open]);
}
