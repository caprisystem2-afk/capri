// Double-submit protection for every entry form.
//
// The bug: clicking Save 3 times quickly saved the entry 3 times.
// useActionState's `pending` only disables the button after React
// re-renders, so rapid clicks (or Enter presses) in that gap each
// dispatched the server action.
//
// Two layers here, plus a server-side duplicate guard in
// lib/dedupe.ts:
//  1. useSubmitGuard — an onSubmit handler that swallows every
//     submit after the first until the action settles.
//  2. SubmitButton — disables itself on the first click (before
//     the submit even dispatches) and shows a saving state while
//     the form is pending.

"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useFormStatus } from "react-dom";

/** onSubmit guard: first submit goes through, repeats are dropped
 *  until `pending` settles back to false. */
export function useSubmitGuard(pending: boolean) {
  const submitted = useRef(false);
  useEffect(() => {
    if (!pending) submitted.current = false;
  }, [pending]);
  return (e: FormEvent<HTMLFormElement>) => {
    if (submitted.current) {
      e.preventDefault();
      return;
    }
    submitted.current = true;
  };
}

/** Submit button for destructive inline actions (Delete, Void,
 *  Deactivate): asks for confirmation first, then disables itself
 *  so the action cannot fire twice. */
export function ConfirmSubmitButton({
  children,
  confirmMessage,
  pendingLabel = "Deleting…",
  className,
}: {
  children: ReactNode;
  confirmMessage: string;
  pendingLabel?: string;
  className?: string;
}) {
  const { pending } = useFormStatus();
  const [clicked, setClicked] = useState(false);
  // Reset the click latch once the action finishes (adjusting
  // state during render, per React docs — no effect needed).
  if (!pending && clicked) setClicked(false);
  const busy = pending || clicked;
  return (
    <button
      type="submit"
      disabled={busy}
      onClick={(e) => {
        if (!window.confirm(confirmMessage)) {
          e.preventDefault();
          return;
        }
        // Deferred for the same reason as SubmitButton above.
        setTimeout(() => setClicked(true), 0);
      }}
      className={className}
    >
      {busy ? pendingLabel : children}
    </button>
  );
}

export function SubmitButton({
  children,
  pendingLabel = "Saving…",
  className,
  name,
  value,
  disabled,
  title,
}: {
  children: ReactNode;
  pendingLabel?: string;
  className?: string;
  name?: string;
  value?: string;
  disabled?: boolean;
  title?: string;
}) {
  const { pending } = useFormStatus();
  const [clicked, setClicked] = useState(false);
  // Reset the click latch once the action finishes (adjusting
  // state during render, per React docs — no effect needed).
  if (!pending && clicked) setClicked(false);
  const busy = pending || clicked;
  return (
    <button
      type="submit"
      name={name}
      value={value}
      disabled={busy || disabled}
      // Defer the self-disable by one tick: disabling the button
      // synchronously inside its own click handler cancels the
      // form submission in some browsers. The submit dispatches
      // first, then the button locks; useSubmitGuard on the form
      // blocks any repeat submit in between.
      onClick={() => setTimeout(() => setClicked(true), 0)}
      className={className}
      title={title}
    >
      {busy ? pendingLabel : children}
    </button>
  );
}
