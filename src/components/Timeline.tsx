import { Button, Heading, Icon, Text } from "crayons.css";
import type { Entry, Logbook } from "../../shared/model";
import { timeLabel } from "../../shared/date";
import { Doodle, Portrait, type Kind } from "./Art";

const feeds = { feed: "", breast: "Breast", formula: "Formula", both: "Breast & formula" };
const changes = { change: "", wet: "Wet", poop: "Poop", both: "Wet & poop" };

function entryTitle(entry: Entry) {
  if (entry.feed && entry.change) return "Feed + change";
  return entry.feed ? "Feed" : entry.change ? "Change" : "Note";
}

export function Tally({ entries }: { entries: Entry[] }) {
  const total = (kind: Kind) => entries.filter((entry) => entry[kind]).length;
  const f = total("feed"),
    c = total("change"),
    n = total("note");
  return (
    <div className="tally">
      <span>
        {f} {f === 1 ? "feed" : "feeds"}
      </span>
      <span>
        {c} {c === 1 ? "change" : "changes"}
      </span>
      <span>
        {n} {n === 1 ? "note" : "notes"}
      </span>
    </div>
  );
}

export function Timeline({
  entries,
  log,
  edit,
}: {
  entries: Entry[];
  log: Logbook;
  edit: (entry: Entry) => void;
}) {
  return (
    <ol className="timeline" aria-label="Daily entries">
      {entries.map((entry) => {
        const { feed, change, note, name, avatar, at } = entry;
        const title = entryTitle(entry);
        const details = [feed && feeds[feed], change && changes[change]]
          .filter(Boolean)
          .join(" · ");
        const time = timeLabel(at, log.zone);
        return (
          <li className="entry" key={entry.id}>
            <div className="stamp">
              <time dateTime={new Date(at).toISOString()}>{time}</time>
              <span className="author">
                <Portrait avatar={avatar} />
                <bdi>{name}</bdi>
              </span>
            </div>
            <div className="track">
              {feed && <Doodle kind="feed" />}
              {change && <Doodle kind="change" />}
              {!feed && !change && <Doodle kind="note" />}
            </div>
            <div className="entry-content">
              <Heading level={3}>{title}</Heading>
              {details && <Text className="details">{details}</Text>}
              {note && (
                <Text dir="auto" className="note-text">
                  {note}
                </Text>
              )}
            </div>
            {entry.author === log.me.id && (
              <Button
                variant="ghost"
                className="edit-entry"
                aria-label={"Edit " + title + " at " + time}
                onClick={() => edit(entry)}
              >
                <Icon name="pencil" />
              </Button>
            )}
          </li>
        );
      })}
    </ol>
  );
}
