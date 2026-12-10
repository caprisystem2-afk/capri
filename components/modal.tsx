// Shared Modal — the only modal in the app. Plain React + Tailwind,
// no dependencies. Flat styling to match the rest of the app: white
// panel, pale-green border, subtle shadow only. No gradients, no glass.
//
// Closes on Escape and on backdrop click, focuses the panel on open,
// locks body scroll while open, and unmounts its children when closed
// (so a form inside starts fresh every time it opens). Tab stays
// trapped inside the panel, and closing returns focus to whatever
// opened the modal (usually the trigger button).

"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";

const FOCUSABLE =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

const SIZES = {
  sm: "max-w-md",
  md: "max-w-lg",
  lg: "max-w-4xl",
} as const;

export type ModalSize = keyof typeof SIZES;

export function Modal({
  open,
  onClose,
  title,
  size = "md",
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  size?: ModalSize;
  children: ReactNode;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const previouslyFocusedRef = useRef<Element | null>(null);

  // Close on Escape; keep Tab / Shift+Tab inside the panel.
  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        onClose();
        return;
      }
      if (e.key !== "Tab" || !panelRef.current) return;
      const focusable = panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE);
      if (focusable.length === 0) {
        e.preventDefault();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  // Lock body scroll while open, focus the panel, and remember what
  // had focus so closing can give it back (usually the trigger button).
  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    previouslyFocusedRef.current = document.activeElement;
    panelRef.current?.focus();
    return () => {
      document.body.style.overflow = previous;
      const el = previouslyFocusedRef.current;
      if (el instanceof HTMLElement && document.contains(el)) el.focus();
    };
  }, [open]);

  // Closed modals render nothing (so a form inside starts fresh on
  // every open). `open` is only ever true after a client interaction,
  // so document exists here; the check keeps the server render safe.
  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/50 p-4 print:hidden sm:items-center"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`my-4 w-full ${SIZES[size]} rounded border border-[#cfe3d8] bg-white shadow-lg focus:outline-none sm:my-0`}
      >
        <div className="flex items-center justify-between gap-3 border-b border-[#cfe3d8] px-5 py-3">
          <h2 className="text-lg font-bold text-black">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex shrink-0 items-center justify-center rounded border border-gray-300 bg-white px-2 py-1 text-sm font-semibold text-black hover:bg-gray-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#023f30] max-md:h-10 max-md:w-10 max-md:px-0 max-md:py-0"
          >
            ✕
          </button>
        </div>
        <div className="max-h-[calc(100vh-11rem)] overflow-y-auto px-5 py-4">{children}</div>
      </div>
    </div>,
    document.body,
  );
}
