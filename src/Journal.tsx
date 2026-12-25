import {
  Button,
  Heading,
  Highlight,
  Icon,
  IconButton,
  SegmentedControl,
  Separator,
  Text,
} from "crayons.css";
import { useEffect, useState } from "react";
import { FIRST_DAY, clockAt, shift } from "../shared/date";
import type { Entry, Logbook } from "../shared/model";
import { useI18n, type ErrorKey } from "./i18n";
import { Dawn, Doodle, kinds, Portrait, Wordmark, type Kind } from "./components/Art";
import { EntryCard } from "./components/EntryCard";
import { HouseholdSheet } from "./components/HouseholdSheet";
import { Tally, Timeline } from "./components/Timeline";
import { Week } from "./components/Week";
import { Editor } from "./Editor";

type Props = {
  slug: string;
  log: Logbook;
  go: (day?: string) => void;
  refresh: () => Promise<void> | void;
  error: ErrorKey | "";
  signedOut: (remember: boolean) => void;
};

export function Journal({ slug, log, go, refresh, error, signedOut }: Props) {
  const { t, date, range, elapsed } = useI18n();
  const [mode, setMode] = useState<"day" | "week">("day");
  const [account, setAccount] = useState(false);
  const [editor, setEditor] = useState<Entry | Kind>();
  const [viewingId, setViewingId] = useState<string>();
  const [now, setNow] = useState(Date.now);
  const [online, setOnline] = useState(navigator.onLine);
  const viewing = viewingId ? log.entries.find((entry) => entry.id === viewingId) : undefined;
  const week = mode === "week";
  const current = log.end === log.today;
  const start = shift(log.end, -6);
  const heading = week
    ? range(start, log.end)
    : current
      ? t.today
      : log.end === shift(log.today, -1)
        ? t.yesterday
        : date(log.end, { weekday: "long" });
  const entries = log.entries.filter((entry) => entry.day === log.end);
  const last = {
    feed: log.lastFeed,
    change: log.lastChange,
    note: log.entries.find((e) => e.note)?.at,
  };
  const step = week ? 7 : 1;
  const previous = shift(log.end, -step);
  const next = shift(log.end, step);

  useEffect(() => {
    function tick() {
      const time = Date.now();
      setNow(time);
      setOnline(navigator.onLine);
      if (!document.hidden && navigator.onLine && clockAt(time, log.zone).day !== log.today)
        refresh();
    }
    const timer = setInterval(tick, 30_000);
    document.addEventListener("visibilitychange", tick);
    window.addEventListener("offline", tick);
    window.addEventListener("online", tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
      window.removeEventListener("offline", tick);
      window.removeEventListener("online", tick);
    };
  }, [log.zone, log.today, refresh]);

  function choose(day?: string) {
    setMode("day");
    go(day);
    window.scrollTo(0, 0);
  }

  return (
    <main className="journal">
      <header className="masthead">
        <Button variant="ghost" className="brand" aria-label={t.goToday} onClick={() => choose()}>
          <Dawn />
          <Wordmark />
        </Button>
        <SegmentedControl
          aria-label={t.view}
          options={[
            { value: "day", label: t.day },
            { value: "week", label: t.week },
          ]}
          sketchIn
          value={mode}
          onValueChange={setMode}
        />
        <Button
          variant="ghost"
          aria-label={t.profileLabel(log.me.name)}
          className="profile"
          onClick={() => setAccount(true)}
        >
          <Portrait avatar={log.me.avatar} />
          <Icon name="chevron-down" />
        </Button>
      </header>
      <Separator />
      {(!online || error) && (
        <div className="connection" role="status">
          <Text>{online && error ? t.errors[error] : t.offline}</Text>
          {online && (
            <Button variant="outline" size="sm" onClick={refresh}>
              {t.retry}
            </Button>
          )}
        </div>
      )}
      <nav className="day-nav" aria-label={week ? t.browseWeeks : t.browseDays}>
        <IconButton
          variant="outline"
          icon="chevron-left"
          aria-label={week ? t.previousWeek : t.previousDay}
          disabled={previous < FIRST_DAY}
          onClick={() => go(previous)}
        />
        <div aria-live="polite" className="date-title">
          <Heading level={1}>
            <Highlight>{heading}</Highlight>
          </Heading>
          <Text>
            {week
              ? start.slice(0, 4) === log.end.slice(0, 4)
                ? log.end.slice(0, 4)
                : start.slice(0, 4) + "–" + log.end.slice(0, 4)
              : date(log.end, {
                  weekday: log.end >= shift(log.today, -1) ? "long" : undefined,
                  month: "short",
                  day: "numeric",
                  year: log.end.slice(0, 4) !== log.today.slice(0, 4) ? "numeric" : undefined,
                })}
          </Text>
        </div>
        <IconButton
          variant="outline"
          icon="chevron-right"
          aria-label={week ? t.nextWeek : t.nextDay}
          disabled={current}
          onClick={() => go(next >= log.today ? undefined : next)}
        />
      </nav>
      {!current && (
        <Button className="go-today" variant="ghost" size="sm" onClick={() => go()}>
          <Icon name="undo" />
          {t.backToToday}
        </Button>
      )}
      {week ? (
        <Week log={log} choose={choose} />
      ) : (
        <>
          <div className="quick-actions" role="group" aria-label={t.logEntry}>
            {kinds.map((kind) => {
              const time = last[kind];
              return (
                <div className="quick" key={kind}>
                  <Button
                    variant="ghost"
                    color={kind === "feed" ? "blue" : kind === "change" ? "teal" : "purple"}
                    onClick={() => setEditor(kind)}
                  >
                    <Doodle kind={kind} />
                    <span>{t[kind]}</span>
                  </Button>
                  {current && time && <span className="relative">{elapsed(time, now)}</span>}
                </div>
              );
            })}
          </div>
          <section className="day-log" aria-label={t.dailyLog}>
            {entries.length > 0 ? (
              <>
                <Tally entries={entries} />
                <Timeline
                  log={log}
                  entries={entries}
                  edit={setEditor}
                  view={(entry) => setViewingId(entry.id)}
                />
              </>
            ) : (
              <div className="empty">
                <Separator />
                <Heading level={2}>{current ? t.emptyToday : t.emptyDay}</Heading>
                <Text>{current ? t.tapDrawing : t.addAbove}</Text>
                {current && (
                  <Button variant="outline" onClick={() => setAccount(true)}>
                    <Icon name="plus" /> {t.invite}
                  </Button>
                )}
              </div>
            )}
          </section>
        </>
      )}
      {editor && (
        <Editor
          slug={slug}
          log={log}
          target={editor}
          close={() => setEditor(undefined)}
          done={(day) => {
            setEditor(undefined);
            setNow(Date.now());
            go(day);
          }}
        />
      )}
      {viewing && <EntryCard log={log} entry={viewing} close={() => setViewingId(undefined)} />}
      {account && (
        <HouseholdSheet
          slug={slug}
          log={log}
          now={now}
          close={() => setAccount(false)}
          refresh={refresh}
          signedOut={signedOut}
        />
      )}
    </main>
  );
}
