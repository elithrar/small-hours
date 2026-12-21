import { Button, Icon } from "crayons.css";
import type { Logbook } from "../../shared/model";
import { dateLabel, shift } from "../../shared/date";
import { Doodle } from "./Art";
import { Tally } from "./Timeline";

export function Week({ log, choose }: { log: Logbook; choose: (day: string) => void }) {
  const days = Array.from({ length: 7 }, (_, i) => {
    const day = shift(log.end, i - 6);
    const entries = log.entries.filter((e) => e.day === day);
    return {
      day,
      feeds: entries.filter((e) => e.feed).length,
      changes: entries.filter((e) => e.change).length,
      notes: entries.filter((e) => e.note).length,
    };
  });
  const peak = Math.max(1, ...days.flatMap((day) => [day.feeds, day.changes]));
  return (
    <section className="week" aria-label="Weekly totals">
      <Tally entries={log.entries} />
      <svg viewBox="0 0 350 90" className="trends" aria-hidden="true">
        {days.map(({ day }, i) => (
          <path
            key={day}
            stroke="#172137"
            opacity=".22"
            strokeDasharray="2 5"
            d={"M" + (25 + 50 * i) + " 6v72"}
          />
        ))}
        {(["feeds", "changes"] as const).map((key) => {
          const dots = days.map((day, i) => ({ x: 25 + 50 * i, y: 76 - (day[key] * 64) / peak }));
          const [first, ...rest] = dots;
          const path = rest
            .map(
              ({ x, y }, i) =>
                "Q" + (x - 26) + " " + (dots[i]!.y + (i % 2 ? 1 : -1)) + " " + x + " " + y,
            )
            .join(" ");
          return (
            <g key={key} className={key} fill="currentColor">
              <path
                stroke="currentColor"
                fill="none"
                strokeWidth="3.4"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeDasharray={key === "changes" ? "7 5" : undefined}
                d={"M" + first!.x + " " + first!.y + " " + path}
              />
              {dots.map(({ x, y }, i) => (
                <circle key={i} cx={x} cy={y} r={key === "changes" ? 3.8 : 5.4} />
              ))}
            </g>
          );
        })}
      </svg>
      <div className="weekdays" aria-hidden="true">
        {days.map(({ day }) => (
          <span key={day}>{dateLabel(day, { weekday: "short" })}</span>
        ))}
      </div>
      <div className="week-heading" aria-hidden="true">
        <span>Day</span>
        <span className="feeds">
          <Doodle kind="feed" />
          Feeds
        </span>
        <span className="changes">
          <Doodle kind="change" />
          Changes
        </span>
        <span>
          <Doodle kind="note" />
          Notes
        </span>
      </div>
      {days.toReversed().map(({ day, feeds, changes, notes }) => {
        const label =
          day === log.today ? "Today" : dateLabel(day, { month: "short", day: "numeric" });
        return (
          <Button
            variant="ghost"
            className="week-row"
            key={day}
            onClick={() => choose(day)}
            aria-label={
              label + ", " + feeds + " feeds, " + changes + " changes, " + notes + " notes"
            }
          >
            <span>{label}</span>
            <span>{feeds}</span>
            <span>{changes}</span>
            <span>{notes}</span>
            <Icon name="chevron-right" />
          </Button>
        );
      })}
    </section>
  );
}
