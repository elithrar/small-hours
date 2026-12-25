import { Button, Heading, Icon, Text } from "crayons.css";
import type { Entry, Logbook } from "../../shared/model";
import { useI18n } from "../i18n";
import { Doodle, kinds, Portrait } from "./Art";

export function Tally({ entries }: { entries: Entry[] }) {
  const { count } = useI18n();
  return (
    <div className="tally">
      {kinds.map((kind) => (
        <span key={kind}>{count(kind, entries.filter((entry) => entry[kind]).length)}</span>
      ))}
    </div>
  );
}

export function Timeline({
  entries,
  log,
  edit,
  view,
}: {
  entries: Entry[];
  log: Logbook;
  edit: (entry: Entry) => void;
  view: (entry: Entry) => void;
}) {
  const { t, time } = useI18n();
  const timeLabel = time(log.zone);
  const feeds = { feed: "", breast: t.breast, formula: t.formula, both: t.bothFeeds };
  const changes = { change: "", wet: t.wet, poop: t.poop, both: t.bothChanges };
  const canEditAll = log.me.role === "owner" || log.me.role === "editor";
  return (
    <ol className="timeline" aria-label={t.dailyEntries}>
      {entries.map((entry) => {
        const { feed, change, note, name, avatar, at } = entry;
        const title = feed && change ? t.feedChange : feed ? t.feed : change ? t.change : t.note;
        const details = [feed && feeds[feed], change && changes[change]]
          .filter(Boolean)
          .join(" · ");
        const stamp = timeLabel(at);
        const editable = canEditAll || entry.author === log.me.id;
        return (
          <li className="entry" key={entry.id}>
            <div className="stamp">
              <time dateTime={new Date(at).toISOString()}>{stamp}</time>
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
            {editable ? (
              <Button
                variant="ghost"
                className="edit-entry"
                aria-label={t.editAt(title, stamp)}
                onClick={() => edit(entry)}
              >
                <Icon name="pencil" />
              </Button>
            ) : (
              <Button
                variant="ghost"
                className="view-entry"
                aria-label={t.viewAt(title, stamp)}
                onClick={() => view(entry)}
              />
            )}
          </li>
        );
      })}
    </ol>
  );
}
