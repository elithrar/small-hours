import {
  Button,
  DatePicker,
  Field,
  Icon,
  IconButton,
  Text,
  Textarea,
  ToggleButton,
} from "crayons.css";
import { useState } from "react";
import { FIRST_DAY, clockAt, instant } from "../shared/date";
import { NOTE_LIMIT, type Draft, type Entry, type Logbook } from "../shared/model";
import { reason, remove, save } from "./api";
import { Doodle, type Kind } from "./components/Art";
import { ErrorMessage } from "./components/Feedback";
import { Sheet } from "./components/Sheet";
import { TimeWheel } from "./components/TimeWheel";

type Props = {
  slug: string;
  log: Logbook;
  target: Kind | Entry;
  close: () => void;
  done: (day: string) => void;
};

export function Editor({ slug, log, target, close, done }: Props) {
  const existing = typeof target === "string" ? undefined : target;
  const { zone } = log;
  const [id] = useState(() => existing?.id ?? crypto.randomUUID());
  const [at] = useState(() => existing?.at ?? Date.now());
  const [initialTime] = useState(() => ({
    ...clockAt(at, zone),
    day: existing?.day ?? (log.end === log.today ? clockAt(at, zone).day : log.end),
  }));
  const [clock, setClock] = useState(initialTime);
  const [feeding, setFeeding] = useState(existing ? !!existing.feed : target === "feed");
  const [changing, setChanging] = useState(existing ? !!existing.change : target === "change");
  const [breast, setBreast] = useState(existing?.feed === "breast" || existing?.feed === "both");
  const [formula, setFormula] = useState(existing?.feed === "formula" || existing?.feed === "both");
  const [wet, setWet] = useState(existing?.change === "wet" || existing?.change === "both");
  const [poop, setPoop] = useState(existing?.change === "poop" || existing?.change === "both");
  const [note, setNote] = useState(existing?.note ?? "");
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const hasContent = feeding || changing || !!note.trim();
  const isAway = Intl.DateTimeFormat().resolvedOptions().timeZone !== zone;

  async function submit() {
    if (busy || !hasContent) return;
    const when = instant(clock, zone, at);
    if (when === null) {
      setError("That time is skipped by daylight saving. Choose another time.");
      return;
    }
    const draft: Draft = {
      id,
      at: Math.floor(at / 60_000) === when / 60_000 ? at : when,
      feed: feeding
        ? breast && formula
          ? "both"
          : breast
            ? "breast"
            : formula
              ? "formula"
              : "feed"
        : null,
      change: changing ? (wet && poop ? "both" : wet ? "wet" : poop ? "poop" : "change") : null,
      note: note.trim(),
    };
    setBusy(true);
    setError("");
    try {
      await save(slug, existing ? { ...draft, revision: existing.revision } : draft);
      done(clock.day);
    } catch (error) {
      setError(reason(error));
      setBusy(false);
    }
  }

  async function erase() {
    if (!existing || busy) return;
    setBusy(true);
    try {
      await remove(slug, { id, revision: existing.revision });
      done(log.end);
    } catch (error) {
      setError(reason(error));
      setBusy(false);
    }
  }

  if (deleting)
    return (
      <Sheet title="Delete this entry?" busy={busy} close={() => setDeleting(false)}>
        <Text>This removes it for everyone in your household.</Text>
        <ErrorMessage message={error} />
        <div className="sheet-actions">
          <Button disabled={busy} variant="outline" onClick={() => setDeleting(false)}>
            Cancel
          </Button>
          <Button color="red" loading={busy} onClick={() => void erase()}>
            Delete
          </Button>
        </div>
      </Sheet>
    );

  return (
    <Sheet
      className="editor"
      title={existing ? "Edit entry" : "New entry"}
      close={close}
      busy={busy}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <div className="event-toggles">
          <div className="activity">
            <Button
              color="blue"
              variant="outline"
              aria-pressed={feeding}
              onClick={() => setFeeding(!feeding)}
            >
              <Doodle kind="feed" /> Feed
            </Button>
            {feeding && (
              <div className="options" role="group" aria-label="Feeding details">
                <ToggleButton color="blue" pressed={breast} onPressedChange={setBreast}>
                  Breast
                </ToggleButton>
                <ToggleButton color="blue" pressed={formula} onPressedChange={setFormula}>
                  Formula
                </ToggleButton>
              </div>
            )}
          </div>
          <div className="activity">
            <Button
              color="teal"
              variant="outline"
              aria-pressed={changing}
              onClick={() => setChanging(!changing)}
            >
              <Doodle kind="change" /> Change
            </Button>
            {changing && (
              <div className="options" role="group" aria-label="Change details">
                <ToggleButton color="teal" pressed={wet} onPressedChange={setWet}>
                  Wet
                </ToggleButton>
                <ToggleButton color="teal" pressed={poop} onPressedChange={setPoop}>
                  Poop
                </ToggleButton>
              </div>
            )}
          </div>
        </div>
        <div className="when">
          <DatePicker
            label="Date"
            min={FIRST_DAY}
            max={clockAt(Date.now(), zone).day}
            color="blue"
            value={clock.day}
            labels={{ clear: "Reset date", today: isAway ? "Local today" : "Today" }}
            onValueChange={(day) =>
              setClock((current) => ({ ...current, day: day || initialTime.day }))
            }
          />
          <TimeWheel clock={clock} update={setClock} />
        </div>
        {isAway && <Text className="zone">Household time · {zone.replaceAll("_", " ")}</Text>}
        <Field color="purple" label={feeding || changing ? "Notes (optional)" : "Note"}>
          <Textarea
            autoFocus={target === "note"}
            rows={2}
            maxLength={NOTE_LIMIT}
            value={note}
            onChange={(event) => setNote(event.currentTarget.value)}
          />
        </Field>
        <ErrorMessage message={error} />
        <div className="save-actions">
          {existing && (
            <IconButton
              aria-label="Delete entry"
              icon="trash"
              color="red"
              disabled={busy}
              onClick={() => setDeleting(true)}
            />
          )}
          <Button type="submit" size="lg" loading={busy} disabled={!hasContent}>
            <Icon name="check" />
            Done
          </Button>
        </div>
      </form>
    </Sheet>
  );
}
