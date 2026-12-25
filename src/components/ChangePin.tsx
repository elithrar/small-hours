import { Text } from "crayons.css";
import { useState } from "react";
import { changePin, reason } from "../api";
import { useI18n, type ErrorKey } from "../i18n";
import { ErrorMessage } from "./Feedback";
import { PinKeypad } from "./PinPad";
import { Sheet } from "./Sheet";

type Props = {
  slug: string;
  member: string;
  back: () => void;
  close: () => void;
  done: () => void;
};

export function ChangePin({ slug, member, back, close, done }: Props) {
  const { t } = useI18n();
  const [first, setFirst] = useState("");
  const [pin, setPin] = useState("");
  const [error, setError] = useState<ErrorKey | "">("");
  const [busy, setBusy] = useState(false);

  const size = first.length || 6;
  const ready = first ? pin.length === first.length : pin.length >= 4;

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
    if (!first) {
      setFirst(pin);
      setPin("");
      return;
    }
    if (first !== pin) {
      setPin("");
      setError("mismatch");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await changePin(slug, first, pin, member);
      done();
    } catch (error) {
      setError(reason(error));
      setPin("");
      setBusy(false);
    }
  }

  return (
    <Sheet
      className="pin-sheet"
      title={first ? t.confirmNewPIN : t.newPIN}
      close={close}
      busy={busy}
    >
      <div className="pin-sheet-body">
        <div className="pin-sheet-hint" aria-live="polite">
          {error ? (
            <ErrorMessage message={error} />
          ) : (
            <Text>{first ? t.confirmNewPINHint : t.pickNewPIN}</Text>
          )}
        </div>
        <PinKeypad
          pin={pin}
          size={size}
          extra={!first}
          busy={busy}
          ready={ready}
          submitLabel={first ? t.changePIN : t.continue}
          submitIcon={first ? "lock" : "arrow-right"}
          onType={type}
          onErase={erase}
          onBack={goBack}
          onSubmit={() => void submit()}
          onPaste={(value) => {
            setPin(value);
            setError("");
          }}
          handleEscape={false}
        />
      </div>
    </Sheet>
  );
}
