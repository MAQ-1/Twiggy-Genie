"use client";

import { X } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { useLayoutEffect, useRef, type ReactNode } from "react";

export function Logo() {
  return (
    <svg className="logo" viewBox="0 0 30 30" fill="none" aria-hidden="true">
      <rect width="30" height="30" rx="9" fill="#3d5c3f" />
      <path d="M8 20C8 13.4 13.4 8 20 8C20 14.6 14.6 20 8 20Z" fill="#BECF99" />
      <circle cx="20" cy="20" r="2.6" fill="#F1EBAB" />
    </svg>
  );
}

export function GenieMark() {
  return (
    <svg className="mark" viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M12 2L14.4 9.6L22 12L14.4 14.4L12 22L9.6 14.4L2 12L9.6 9.6L12 2Z"
        fill="#DCE4AB"
      />
      <circle cx="19" cy="5" r="1.8" fill="#F1EBAB" />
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
  useLayoutEffect(() => {
    const dialog = ref.current!;
    // Locking the page hides its scrollbar. Keep that width so nothing behind the dialog moves.
    const { body, documentElement } = document;
    const before = body.style.paddingRight;
    body.style.paddingRight = window.innerWidth - documentElement.clientWidth + "px";
    dialog.showModal();
    return () => {
      dialog.close();
      body.style.paddingRight = before;
    };
  }, []);
  return (
    <dialog ref={ref} className={drawer ? "drawer" : undefined} onCancel={close} aria-label={title}>
      <div className="row panelTop">
        <h2>{title}</h2>
        <button className="icon" onClick={close} aria-label="Close">
          <X />
        </button>
      </div>
      <div className="panelBody scroll">{children}</div>
    </dialog>
  );
}

export function SectionHead({ title, hint, children }: { title: string; hint?: string; children?: ReactNode }) {
  return (
    <motion.div
      className="sectionHead"
      initial={{ opacity: 0, y: 16 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-60px" }}
      transition={{ duration: 0.5, ease: [0.2, 0, 0, 1] }}
    >
      <div>
        <h2>{title}</h2>
        {hint && <p>{hint}</p>}
      </div>
      {children}
    </motion.div>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <motion.div
      className="empty"
      initial={{ opacity: 0, scale: 0.97 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.3 }}
    >
      <h2>{title}</h2>
      {children}
    </motion.div>
  );
}

export function Skeleton({ cards = 6 }: { cards?: number }) {
  return (
    <div role="status" aria-label="Loading menus" className="grid three">
      {Array.from({ length: cards }, (_, i) => (
        <motion.div
          key={i}
          className="skeleton"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: i * 0.06, duration: 0.4 }}
        />
      ))}
    </div>
  );
}

/** Animated section wrapper — fades + slides up on scroll. */
export function FadeSection({ children, delay = 0 }: { children: ReactNode; delay?: number }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 28 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-80px" }}
      transition={{ duration: 0.55, ease: [0.2, 0, 0, 1], delay }}
    >
      {children}
    </motion.div>
  );
}
