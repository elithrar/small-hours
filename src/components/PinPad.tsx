import { Button, Heading, Icon, Text } from "crayons.css";
import { useEffect, useState } from "react";
import { authenticate, reason } from "../api";
import { useI18n, type ErrorKey } from "../i18n";
import { Dawn } from "./Art";
import { ErrorMessage } from "./Feedback";

type KeypadProps = {
  pin: string;
  size: number;
  extra: boolean;
  busy: boolean;
  ready: boolean;
  submitLabel: string;
  submitIcon: "lock" | "arrow-right";
  onType: (digit: string) => void;
  onErase: () => void;
  onBack: () => void;
  onSubmit: () => void;
  onPaste: (value: string) => void;
  handleEscape?: boolean;
};

export function PinKeypad({
  pin,
  size,
  extra,
  busy,
  ready,
  submitLabel,
  submitIcon,
  onType,
  onErase,
  onBack,
  onSubmit,
  onPaste,
  handleEscape = true,
}: KeypadProps) {
  const { t, count } = useI18n();

  useEffect(() => {
    function key(event: KeyboardEvent) {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (/^[0-9]$/.test(event.key)) onType(event.key);
      else if (event.key === "Backspace") onErase();
      else if (event.key === "Escape" && handleEscape) onBack();
      else if (event.key === "Enter" && !(event.target instanceof HTMLButtonElement)) onSubmit();
      else return;
      event.preventDefault();
    }
    function paste(event: ClipboardEvent) {
      const value = event.clipboardData?.getData("text")?.trim();
      if (!busy && value && /^[0-9]{4,6}$/.test(value) && value.length <= size) {
        event.preventDefault();
        onPaste(value);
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
    <>
      <div className="pin-dots" aria-live="polite" aria-atomic="true">
        <span className="cr-sr-only">{count("digit", pin.length)}</span>
        {Array.from({ length: size }, (_, i) => (
          <span
            aria-hidden="true"
            key={i}
            className="pin-dot"
            data-filled={i < pin.length}
            data-extra={extra && i >= 4}
          />
        ))}
      </div>
      <div className="keypad" role="group" aria-label={t.keypad}>
        {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => (
          <Digit key={n} n={n} type={onType} busy={busy} />
        ))}
        <Button variant="ghost" onClick={onBack} disabled={busy} className="pad-back">
          {t.back}
        </Button>
        <Digit n={0} type={onType} busy={busy} />
        <Button
          variant="ghost"
          onClick={onErase}
          disabled={!pin || busy}
          aria-label={t.deleteDigit}
        >
          <span className="backspace" aria-hidden="true">
            <Icon name="close" />
          </span>
        </Button>
      </div>
      <Button className="wide" size="lg" disabled={!ready} loading={busy} onClick={onSubmit}>
        {submitLabel} <Icon name={submitIcon} />
      </Button>
    </>
  );
}

type Props = {
  slug?: string;
  back: () => void;
  unlock: (slug: string) => void;
};

export function PinPad({ slug, back, unlock }: Props) {
  const { t } = useI18n();
  const [first, setFirst] = useState("");
  const [pin, setPin] = useState("");
  const [error, setError] = useState<ErrorKey | "">("");
  const [busy, setBusy] = useState(false);
  const size = first.length || 6;
  const ready = first ? pin.length === first.length : pin.length >= 4;
  const title = slug ? t.enterPIN : first ? t.confirmPIN : t.setPIN;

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
      setError("mismatch");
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

  return (
    <main className="setup pin-page">
      <Dawn />
      <div className="setup-heading" aria-live="polite">
        <Heading level={1}>{title}</Heading>
        {error ? (
          <ErrorMessage message={error} />
        ) : (
          <Text>{slug || (first ? t.repeatPIN : t.pickPIN)}</Text>
        )}
      </div>
      <PinKeypad
        pin={pin}
        size={size}
        extra={!first}
        busy={busy}
        ready={ready}
        submitLabel={slug ? t.unlock : first ? t.create : t.continue}
        submitIcon={slug ? "lock" : "arrow-right"}
        onType={type}
        onErase={erase}
        onBack={goBack}
        onSubmit={() => void submit()}
        onPaste={(value) => {
          setPin(value);
          setError("");
        }}
      />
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
