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
import { useI18n, type ErrorKey } from "./i18n";
import { reason, remove, save } from "./api";
import { Doodle, Portrait, type Kind } from "./components/Art";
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
  const { t, language } = useI18n();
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
  const [error, setError] = useState<ErrorKey | "">("");
  const [busy, setBusy] = useState(false);

  const hasContent = feeding || changing || !!note.trim();
  const isAway = Intl.DateTimeFormat().resolvedOptions().timeZone !== zone;

  async function submit() {
    if (busy || !hasContent) return;
    const when = instant(clock, zone, at);
    if (when === null) {
      setError("skippedTime");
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
      await save(slug, existing ? { ...draft, revision: existing.revision } : draft, log.me.id);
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
      await remove(slug, { id, revision: existing.revision }, log.me.id);
      done(log.end);
    } catch (error) {
      setError(reason(error));
      setBusy(false);
    }
  }

  if (deleting)
    return (
      <Sheet title={t.confirmDelete} busy={busy} close={() => setDeleting(false)}>
        <Text>{t.deleteHint}</Text>
        <ErrorMessage message={error} />
        <div className="sheet-actions">
          <Button disabled={busy} variant="outline" onClick={() => setDeleting(false)}>
            {t.cancel}
          </Button>
          <Button color="red" loading={busy} onClick={() => void erase()}>
            {t.delete}
          </Button>
        </div>
      </Sheet>
    );

  return (
    <Sheet className="editor" title={existing ? t.editEntry : t.newEntry} close={close} busy={busy}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        {existing && existing.author !== log.me.id && (
          <div className="editor-author">
            <Portrait avatar={existing.avatar} />
            <Text dir="auto">{t.loggedBy(existing.name)}</Text>
          </div>
        )}
        <div className="event-toggles">
          <div className="activity">
            <Button
              color="blue"
              variant="outline"
              aria-pressed={feeding}
              onClick={() => setFeeding(!feeding)}
            >
              <Doodle kind="feed" /> {t.feed}
            </Button>
            {feeding && (
              <div className="options" role="group" aria-label={t.feedDetails}>
                <ToggleButton color="blue" pressed={breast} onPressedChange={setBreast}>
                  {t.breast}
                </ToggleButton>
                <ToggleButton color="blue" pressed={formula} onPressedChange={setFormula}>
                  {t.formula}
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
              <Doodle kind="change" /> {t.change}
            </Button>
            {changing && (
              <div className="options" role="group" aria-label={t.changeDetails}>
                <ToggleButton color="teal" pressed={wet} onPressedChange={setWet}>
                  {t.wet}
                </ToggleButton>
                <ToggleButton color="teal" pressed={poop} onPressedChange={setPoop}>
                  {t.poop}
                </ToggleButton>
              </div>
            )}
          </div>
        </div>
        <div className="when">
          <DatePicker
            label={t.date}
            placeholder={t.date}
            locale={language}
            min={FIRST_DAY}
            max={clockAt(Date.now(), zone).day}
            color="blue"
            value={clock.day}
            labels={{
              clear: t.resetDate,
              today: isAway ? t.localToday : t.today,
              previousMonth: t.previousMonth,
              nextMonth: t.nextMonth,
              close: t.close,
            }}
            onValueChange={(day) =>
              setClock((current) => ({ ...current, day: day || initialTime.day }))
            }
          />
          <TimeWheel clock={clock} update={setClock} />
        </div>
        {isAway && (
          <Text className="zone">
            {t.householdTime} · {zone.replaceAll("_", " ")}
          </Text>
        )}
        <Field color="purple" label={feeding || changing ? t.optionalNotes : t.note}>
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
              aria-label={t.deleteEntry}
              icon="trash"
              color="red"
              disabled={busy}
              onClick={() => setDeleting(true)}
            />
          )}
          <Button type="submit" size="lg" loading={busy} disabled={!hasContent}>
            <Icon name="check" />
            {t.done}
          </Button>
        </div>
      </form>
    </Sheet>
  );
}
