import { Dialog, IconButton } from "crayons.css";
import type { ReactNode } from "react";

type Props = {
  title: string;
  close: () => void;
  children: ReactNode;
  busy?: boolean;
  className?: string;
};

// In WebKit, Base UI exposes the tab loop boundaries as buttons so that
// VoiceOver can move focus around the dialog. Name the two destinations.
function nameBoundaries(popup: HTMLDivElement | null) {
  const before = popup?.previousElementSibling;
  const after = popup?.nextElementSibling;
  if (before?.hasAttribute("data-base-ui-focus-guard"))
    before.setAttribute("aria-label", "Move to last control");
  if (after?.hasAttribute("data-base-ui-focus-guard"))
    after.setAttribute("aria-label", "Move to first control");
}

export function Sheet({ title, close, children, busy = false, className = "" }: Props) {
  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open && !busy) close();
      }}
    >
      <Dialog.Popup ref={nameBoundaries} className={"sheet " + className}>
        <div className="sheet-heading">
          <Dialog.Title>{title}</Dialog.Title>
          <IconButton icon="close" aria-label="Close" disabled={busy} onClick={close} />
        </div>
        {children}
      </Dialog.Popup>
    </Dialog.Root>
  );
}
