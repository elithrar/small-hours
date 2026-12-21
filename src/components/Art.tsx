import { Icon, Sticker } from "crayons.css";
import dawn from "../art/dawn.webp";
import cloud from "../art/cloud.webp";
import wordmark from "../art/wordmark.webp";
import feed from "../art/feed.webp";
import change from "../art/change.webp";
import note from "../art/note.webp";

const art = { feed, change, note };
export type Kind = keyof typeof art;
export const labels = { feed: "Feed", change: "Change", note: "Note" };
export const kinds: Kind[] = ["feed", "change", "note"];

export function Doodle({ kind }: { kind: Kind }) {
  return (
    <img
      className={"doodle " + kind}
      src={art[kind]}
      alt=""
      width="80"
      height="80"
      draggable={false}
    />
  );
}

export function Dawn() {
  return <img className="dawn" src={dawn} width="160" height="160" alt="" draggable={false} />;
}

export function Wordmark() {
  return (
    <img
      className="wordmark"
      src={wordmark}
      width="360"
      height="78"
      alt="Small Hours"
      draggable={false}
    />
  );
}

export function Sky() {
  return (
    <div className="sky" aria-hidden="true">
      <img src={cloud} className="cloud left" alt="" />
      <img src={cloud} className="cloud right" alt="" />
      <Sticker name="star" className="sky-star" />
      <Sticker name="sparkle" className="sky-sparkle" />
      <Icon name="sparkle" color="orange" className="sky-dot" />
      <Icon name="sparkle" color="blue" className="sky-blue" />
      <Dawn />
    </div>
  );
}

export function Portrait({ avatar }: { avatar: number }) {
  return (
    <span
      aria-hidden="true"
      className="portrait"
      style={{
        backgroundPositionX: (avatar % 6) * 20 + "%",
        backgroundPositionY: (Math.floor(avatar / 6) * 100) / 3 + "%",
      }}
    />
  );
}
