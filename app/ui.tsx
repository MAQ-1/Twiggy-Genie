"use client";

import { X } from "lucide-react";
import { useLayoutEffect, useRef, type ReactNode } from "react";

export function GenieMark() {
  return <svg className="mark" width="72" height="72" viewBox="0 0 84 80" aria-hidden="true">
    <path fill="currentColor" d="M38 2C45 2 43 22 54 29S77 34 77 41 58 46 50 55 45 79 37 79 32 61 22 53 0 48 0 40 16 35 25 25 31 2 38 2"/>
    <path d="M29 36v5m17-5v5m-14 6q6 6 12-1" fill="none" stroke="white" strokeWidth="3.8" strokeLinecap="round"/>
    <path fill="currentColor" d="M68 0Q69 12 80 13 69 14 68 26 66 15 56 13 67 11 68 0M12 55Q13 63 21 64 13 65 12 73 11 65 3 64 11 63 12 55"/>
  </svg>;
}

export function Panel({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  // Closing before React removes the dialog lets the browser return focus to the opener.
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return <dialog ref={ref} onCancel={close} aria-label={title}>
    <div className="row panelTop"><h2>{title}</h2><button className="plain" onClick={close} aria-label="Close"><X /></button></div>
    {children}
  </dialog>;
}
