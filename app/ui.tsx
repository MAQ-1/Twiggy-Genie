"use client";

import { X } from "lucide-react";
import { useLayoutEffect, useRef, type ReactNode } from "react";

export function Logo() {
  return (
    <svg className="logo" viewBox="0 0 28 28" fill="none" aria-hidden="true">
      <rect width="28" height="28" rx="8" fill="#153D35" />
      <path d="M9 19C9 13.5 13.5 9 19 9C19 14.5 14.5 19 9 19Z" fill="#BFE3BD" />
      <circle cx="18.5" cy="18.5" r="2.2" fill="#DCD2EB" />
    </svg>
  );
}
export function GenieMark() {
  return (
    <svg className="mark" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 2L14.4 9.6L22 12L14.4 14.4L12 22L9.6 14.4L2 12L9.6 9.6L12 2Z" fill="#BFE3BD" />
      <circle cx="18.5" cy="5.5" r="1.5" fill="#DCD2EB" />
    </svg>
  );
}

export function Panel({
  title,
  close,
  drawer = false,
  children,
}: {
  title: string;
  close: () => void;
  drawer?: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  // Closing before React removes the dialog lets the browser return focus to the opener.
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog ref={ref} className={drawer ? "drawer" : undefined} onCancel={close} aria-label={title}>
      <div className="row panelTop">
        <h2>{title}</h2>
        <button className="icon" onClick={close} aria-label="Close">
          <X />
        </button>
      </div>
      {children}
    </dialog>
  );
}

export function SectionHead({ title, hint, children }: { title: string; hint?: string; children?: ReactNode }) {
  return (
    <div className="sectionHead">
      <div>
        <h2>{title}</h2>
        {hint && <p>{hint}</p>}
      </div>
      {children}
    </div>
  );
}

// Also used for errors, with an action to recover.
export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <h2>{title}</h2>
      {children}
    </div>
  );
}

export function Skeleton({ cards = 6 }: { cards?: number }) {
  return (
    <div role="status" aria-label="Loading menus" className="grid three">
      {Array.from({ length: cards }, (_, i) => (
        <div key={i} className="skeleton" />
      ))}
    </div>
  );
}
