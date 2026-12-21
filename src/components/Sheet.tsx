import { Dialog, IconButton } from "crayons.css";
import { useLayoutEffect, type ReactNode } from "react";

type Props = {
  title: string;
  close: () => void;
  children: ReactNode;
  busy?: boolean;
  className?: string;
};

// In WebKit, Base UI exposes the tab loop boundaries as buttons so that
// VoiceOver can move focus around the dialog. Name the two destinations.
function nameBoundaries(popup: Element | null) {
  const before = popup?.previousElementSibling;
  const after = popup?.nextElementSibling;
  if (before?.hasAttribute("data-base-ui-focus-guard"))
    before.setAttribute("aria-label", "Move to last control");
  if (after?.hasAttribute("data-base-ui-focus-guard"))
    after.setAttribute("aria-label", "Move to first control");
}

export function Sheet({ title, close, children, busy = false, className = "" }: Props) {
  // Focusing a text field can pan the page behind a fixed dialog on iOS,
  // even with overflow locked. Keep the original spot for edits deep in the day.
  useLayoutEffect(() => {
    const top = window.scrollY;
    return () => {
      if (window.scrollY !== top) window.scrollTo({ top, behavior: "instant" });
    };
  }, []);

  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open && !busy) close();
      }}
    >
      <Dialog.Popup
        ref={nameBoundaries}
        className={"sheet " + className}
        onFocusCapture={(e) => {
          // A nested Crayons calendar uses its own portal and focus guards.
          if (!e.currentTarget.contains(e.target)) nameBoundaries(e.target.closest(".cr-popup"));
        }}
      >
        <div className="sheet-heading">
          <Dialog.Title>{title}</Dialog.Title>
          <IconButton icon="close" aria-label="Close" disabled={busy} onClick={close} />
        </div>
        {children}
      </Dialog.Popup>
    </Dialog.Root>
  );
}
