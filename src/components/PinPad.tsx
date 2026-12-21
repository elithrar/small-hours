import { Button, Heading, Icon, Text } from "crayons.css";
import { useEffect, useState } from "react";
import { authenticate, reason } from "../api";
import { Dawn } from "./Art";
import { ErrorMessage } from "./Feedback";

type Props = {
  slug?: string;
  back: () => void;
  unlock: (slug: string) => void;
};

export function PinPad({ slug, back, unlock }: Props) {
  const [first, setFirst] = useState("");
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const size = first.length || 6;
  const ready = first ? pin.length === first.length : pin.length >= 4;
  const title = slug ? "Enter your PIN" : first ? "Confirm your PIN" : "Set a household PIN";

  function type(value: string) {
    if (busy) return;
    setError("");
    setPin((previous) => (previous + value).slice(0, size));
  }

  function erase() {
    if (busy) return;
    setError("");
    setPin((previous) => previous.slice(0, -1));
  }

  function goBack() {
    if (busy) return;
    if (!first) return back();
    setFirst("");
    setPin("");
    setError("");
  }

  async function submit() {
    if (!ready || busy) return;
    if (!slug && !first) {
      setFirst(pin);
      setPin("");
      return;
    }
    if (first && first !== pin) {
      setPin("");
      setError("Those PINs don’t match. Try again.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      unlock(await authenticate(pin, slug, first || undefined));
    } catch (error) {
      setError(reason(error));
      setPin("");
      setBusy(false);
    }
  }

  useEffect(() => {
    function key(event: KeyboardEvent) {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (/^[0-9]$/.test(event.key)) type(event.key);
      else if (event.key === "Backspace") erase();
      else if (event.key === "Escape") goBack();
      else if (event.key === "Enter" && !(event.target instanceof HTMLButtonElement)) void submit();
      else return;
      event.preventDefault();
    }
    function paste(event: ClipboardEvent) {
      const value = event.clipboardData?.getData("text")?.trim();
      if (!busy && value && /^[0-9]{4,6}$/.test(value) && value.length <= size) {
        event.preventDefault();
        setPin(value);
        setError("");
      }
    }
    window.addEventListener("keydown", key);
    window.addEventListener("paste", paste);
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener("paste", paste);
    };
  });

  return (
    <main className="setup pin-page">
      <Dawn />
      <div className="setup-heading" aria-live="polite">
        <Heading level={1}>{title}</Heading>
        {error ? (
          <ErrorMessage message={error} />
        ) : (
          <Text>
            {slug ||
              (first
                ? "Enter the same digits again."
                : "Pick 4–6 digits to share with your household.")}
          </Text>
        )}
      </div>
      <div className="pin-dots" aria-live="polite" aria-atomic="true">
        <span className="cr-sr-only">{pin.length} digits entered</span>
        {Array.from({ length: size }, (_, i) => (
          <span
            aria-hidden="true"
            key={i}
            className="pin-dot"
            data-filled={i < pin.length}
            data-extra={!first && i >= 4}
          />
        ))}
      </div>
      <div className="keypad" role="group" aria-label="PIN keypad">
        {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => (
          <Digit key={n} n={n} type={type} busy={busy} />
        ))}
        <Button variant="ghost" onClick={goBack} disabled={busy} className="pad-back">
          Back
        </Button>
        <Digit n={0} type={type} busy={busy} />
        <Button variant="ghost" onClick={erase} disabled={!pin || busy} aria-label="Delete digit">
          <span className="backspace" aria-hidden="true">
            <Icon name="close" />
          </span>
        </Button>
      </div>
      <Button
        className="wide"
        size="lg"
        disabled={!ready}
        loading={busy}
        onClick={() => void submit()}
      >
        {slug ? "Unlock" : first ? "Create household" : "Continue"}{" "}
        <Icon name={slug ? "lock" : "arrow-right"} />
      </Button>
    </main>
  );
}

function Digit({ n, type, busy }: { n: number; type: (n: string) => void; busy: boolean }) {
  return (
    <Button variant="ghost" className="digit" disabled={busy} onClick={() => type(String(n))}>
      {n}
    </Button>
  );
}
