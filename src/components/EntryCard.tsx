import { Badge, Card, Heading, Icon, Separator, Text, type CrayonColor } from "crayons.css";
import type { Entry, Logbook, Role } from "../../shared/model";
import { useI18n } from "../i18n";
import { Doodle, Portrait } from "./Art";
import { Sheet } from "./Sheet";

const roleColors: Record<Role, CrayonColor> = {
  owner: "yellow",
  editor: "teal",
  viewer: "graphite",
};

type Props = {
  log: Logbook;
  entry: Entry;
  close: () => void;
};

export function EntryCard({ log, entry, close }: Props) {
  const { t, date, time } = useI18n();
  const { feed, change, note, name, avatar, at, day, author } = entry;
  const title = feed && change ? t.feedChange : feed ? t.feed : change ? t.change : t.note;
  const feeds = { feed: "", breast: t.breast, formula: t.formula, both: t.bothFeeds };
  const changes = { change: "", wet: t.wet, poop: t.poop, both: t.bothChanges };
  const details = [feed && feeds[feed], change && changes[change]].filter(Boolean).join(" · ");
  const timeLabel = time(log.zone);
  const isAway = Intl.DateTimeFormat().resolvedOptions().timeZone !== log.zone;
  const member = log.members?.find((person) => person.id === author);
  const roleLabel = (role: Role) =>
    role === "owner" ? t.owner : role === "editor" ? t.editor : t.viewer;
  const cardColor: CrayonColor =
    feed && change ? "yellow" : feed ? "blue" : change ? "teal" : "purple";

  return (
    <Sheet className="entry-card-sheet" title={title} close={close}>
      <Card className="entry-card" tape color={cardColor}>
        <div className="entry-card-author">
          <Portrait avatar={avatar} />
          <div className="entry-card-who">
            <div className="entry-card-name-row">
              <Heading level={3} dir="auto">
                {name}
              </Heading>
              {member && (
                <Badge color={roleColors[member.role]}>
                  {member.role === "owner" && <Icon name="star" />}
                  {member.role === "editor" && <Icon name="pencil" />}
                  {roleLabel(member.role)}
                </Badge>
              )}
            </div>
            <Text className="entry-card-when">
              {date(day, { weekday: "short", month: "short", day: "numeric" })} · {timeLabel(at)}
            </Text>
            {isAway && (
              <Text className="entry-card-zone">
                {t.householdTime} · {log.zone.replaceAll("_", " ")}
              </Text>
            )}
          </div>
        </div>
        <Separator />
        <div className="entry-card-body">
          <div className="entry-card-doodles">
            {feed && <Doodle kind="feed" />}
            {change && <Doodle kind="change" />}
            {!feed && !change && <Doodle kind="note" />}
          </div>
          <div className="entry-card-info">
            {details && <Text className="details">{details}</Text>}
            {note && (
              <Text dir="auto" className="note-text">
                {note}
              </Text>
            )}
            {!details && !note && <Text className="details">{title}</Text>}
          </div>
        </div>
      </Card>
    </Sheet>
  );
}
