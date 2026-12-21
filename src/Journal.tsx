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
import { FIRST_DAY, clockAt, dateLabel, elapsed, shift } from "../shared/date";
import type { Entry, Logbook } from "../shared/model";
import { Dawn, Doodle, kinds, labels, Portrait, Wordmark, type Kind } from "./components/Art";
import { HouseholdSheet } from "./components/HouseholdSheet";
import { Tally, Timeline } from "./components/Timeline";
import { Week } from "./components/Week";
import { Editor } from "./Editor";

type Props = {
  slug: string;
  log: Logbook;
  go: (day?: string) => void;
  refresh: () => void;
  error: string;
  back: () => void;
};

function range(end: string) {
  const start = shift(end, -6);
  const month = end.slice(0, 7) !== start.slice(0, 7);
  return (
    dateLabel(start, { month: "short", day: "numeric" }) +
    " – " +
    dateLabel(end, { month: month ? "short" : undefined, day: "numeric" })
  );
}

function periodLabel(log: Logbook, week: boolean) {
  const { today, end } = log;
  if (week) return range(end);
  if (today === end) return "Today";
  if (end === shift(today, -1)) return "Yesterday";
  return dateLabel(end, { weekday: "long" });
}

export function Journal({ slug, log, go, refresh, error, back }: Props) {
  const [mode, setMode] = useState<"day" | "week">("day");
  const [account, setAccount] = useState(false);
  const [editor, setEditor] = useState<Entry | Kind>();
  const [now, setNow] = useState(Date.now);
  const [online, setOnline] = useState(navigator.onLine);
  const week = mode === "week";
  const current = log.end === log.today;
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
        <Button
          variant="ghost"
          className="brand"
          aria-label="Small Hours, go to today"
          onClick={() => choose()}
        >
          <Dawn />
          <Wordmark />
        </Button>
        <SegmentedControl
          aria-label="View"
          options={[
            { value: "day", label: "Day" },
            { value: "week", label: "Week" },
          ]}
          sketchIn
          value={mode}
          onValueChange={setMode}
        />
        <Button
          variant="ghost"
          aria-label={"Household and profile, " + log.me.name}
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
          <Text>{online ? error : "Offline · Entries may be out of date."}</Text>
          {online && (
            <Button variant="outline" size="sm" onClick={refresh}>
              Retry
            </Button>
          )}
        </div>
      )}
      <nav className="day-nav" aria-label={week ? "Browse weeks" : "Browse days"}>
        <IconButton
          variant="outline"
          icon="chevron-left"
          aria-label={"Previous " + mode}
          disabled={previous < FIRST_DAY}
          onClick={() => go(previous)}
        />
        <div aria-live="polite" className="date-title">
          <Heading level={1}>
            <Highlight>{periodLabel(log, week)}</Highlight>
          </Heading>
          <Text>
            {week
              ? log.end.slice(0, 4)
              : dateLabel(log.end, {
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
          aria-label={"Next " + mode}
          disabled={current}
          onClick={() => go(next >= log.today ? undefined : next)}
        />
      </nav>
      {!current && (
        <Button className="go-today" variant="ghost" size="sm" onClick={() => go()}>
          <Icon name="undo" />
          Back to today
        </Button>
      )}
      {week ? (
        <Week log={log} choose={choose} />
      ) : (
        <>
          <div className="quick-actions" role="group" aria-label="Log an entry">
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
                    <span>{labels[kind]}</span>
                  </Button>
                  {current && time && <span className="relative">{elapsed(time, now)}</span>}
                </div>
              );
            })}
          </div>
          <section className="day-log" aria-label="Daily log">
            {entries.length > 0 ? (
              <>
                <Tally entries={entries} />
                <Timeline log={log} entries={entries} edit={setEditor} />
              </>
            ) : (
              <div className="empty">
                <Separator />
                <Heading level={2}>
                  {current ? "Nothing logged yet" : "No entries this day"}
                </Heading>
                <Text>
                  {current ? "Tap a drawing to add an entry." : "You can still add an entry above."}
                </Text>
                {current && (
                  <Button variant="outline" onClick={() => setAccount(true)}>
                    <Icon name="plus" /> Invite someone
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
      {account && (
        <HouseholdSheet
          slug={slug}
          log={log}
          close={() => setAccount(false)}
          refresh={refresh}
          back={back}
        />
      )}
    </main>
  );
}
