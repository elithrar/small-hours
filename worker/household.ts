import { DurableObject } from "cloudflare:workers";
import { parse } from "valibot";
import { avatarSchema } from "../shared/avatar";
import { clockAt, shift } from "../shared/date";
import type { Draft, Edit, Entry, Logbook, Profile, Removal } from "../shared/model";
import { DAY_MS, pinHash, PROFILE_MINUTES, SESSION_DAYS } from "./auth";
import { json, locked, problem } from "./http";

type Settings = { zone: string; salt: Uint8Array<ArrayBuffer>; hash: ArrayBuffer };
type Session = { member: string | null; expires: number };

type Stored<T> = Omit<T, "avatar"> & { avatar: string };

function withPortrait<T extends { avatar: string }>(row: T) {
  const { avatar, ...rest } = row;
  return { ...rest, avatar: parse(avatarSchema, JSON.parse(avatar)) };
}

const schema = `
  CREATE TABLE IF NOT EXISTS members (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, avatar TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS sessions (
    key TEXT PRIMARY KEY, member TEXT REFERENCES members(id), expires INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS entries (
    id TEXT PRIMARY KEY, author TEXT NOT NULL REFERENCES members(id),
    at INTEGER NOT NULL, day TEXT NOT NULL, feed TEXT, change TEXT, note TEXT NOT NULL,
    revision INTEGER NOT NULL DEFAULT 1
  );
  CREATE INDEX IF NOT EXISTS on_day ON entries(day, at);
  CREATE INDEX IF NOT EXISTS feeds ON entries(at) WHERE feed IS NOT NULL;
  CREATE INDEX IF NOT EXISTS changes ON entries(at) WHERE change IS NOT NULL;
`;

export class Household extends DurableObject<Env> {
  private readonly sql: SqlStorage;
  private get settings() {
    return this.ctx.storage.kv.get<Settings>("settings");
  }

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    // A mistyped link must not create a household or persistent tables.
    if (this.settings) this.sql.exec(schema);
  }

  private startSession(key: string) {
    this.sql.exec("DELETE FROM sessions WHERE expires <= ?", Date.now());
    this.sql.exec(
      "INSERT INTO sessions (key, expires) VALUES (?, ?)",
      key,
      Date.now() + PROFILE_MINUTES * 60_000,
    );
  }

  async create(pin: string, zone: string, key: string) {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const hash = await pinHash(pin, salt);
    // No await between the collision check and the final write.
    if (this.settings) return false;
    this.ctx.storage.transactionSync(() => {
      this.sql.exec(schema);
      this.ctx.storage.kv.put("settings", { zone, salt, hash });
      this.startSession(key);
    });
    return true;
  }

  async unlock(pin: string, key: string) {
    const settings = this.settings;
    const hash = await pinHash(pin, settings?.salt ?? new Uint8Array(16));
    if (!settings || !crypto.subtle.timingSafeEqual(hash, settings.hash)) return false;
    this.startSession(key);
    return true;
  }

  private session(key: string) {
    if (!this.settings) return;
    return this.sql
      .exec<Session>(
        "SELECT member, expires FROM sessions WHERE key = ? AND expires > ?",
        key,
        Date.now(),
      )
      .toArray()[0];
  }

  private renew(key: string, member: string) {
    this.sql.exec(
      "UPDATE sessions SET member = ?, expires = ? WHERE key = ?",
      member,
      Date.now() + SESSION_DAYS * DAY_MS,
      key,
    );
  }

  profile(key: string, profile: Profile) {
    const session = this.session(key);
    if (!session) return locked();
    const member = session.member ?? crypto.randomUUID();
    this.sql.exec(
      "INSERT INTO members (id, name, avatar) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET name = excluded.name, avatar = excluded.avatar",
      member,
      profile.name,
      JSON.stringify(profile.avatar),
    );
    this.renew(key, member);
    if (session.member) this.notify();
    return new Response(null, { status: 204 });
  }

  logout(key: string) {
    if (this.settings) this.sql.exec("DELETE FROM sessions WHERE key = ?", key);
    for (const socket of this.ctx.getWebSockets(key)) socket.close(1000, "Signed out");
  }

  snapshot(key: string, requested: string | null) {
    const settings = this.settings;
    const session = this.session(key);
    if (!settings || !session) return locked();
    if (!session.member) return json({ state: "profile" });
    const { zone } = settings;
    const today = clockAt(Date.now(), zone).day;
    const end = requested && requested < today ? requested : today;
    const me = withPortrait(
      this.sql
        .exec<Stored<Logbook["me"]>>("SELECT * FROM members WHERE id = ?", session.member)
        .one(),
    );
    const entries = this.sql
      .exec<Stored<Entry>>(
        `SELECT e.*, m.name, m.avatar FROM entries AS e JOIN members AS m ON e.author = m.id
        WHERE e.day BETWEEN ? AND ? ORDER BY e.at DESC, e.rowid DESC`,
        shift(end, -6),
        end,
      )
      .toArray()
      .map(withPortrait);
    const latest = this.sql
      .exec<Pick<Logbook, "lastFeed" | "lastChange">>(
        `SELECT (SELECT MAX(at) FROM entries WHERE feed IS NOT NULL) AS lastFeed,
              (SELECT MAX(at) FROM entries WHERE change IS NOT NULL) AS lastChange`,
      )
      .one();
    const refresh = session.expires < Date.now() + (SESSION_DAYS - 1) * DAY_MS;
    if (refresh) this.renew(key, session.member);
    return json(
      { state: "ready", me, zone, today, end, entries, ...latest } satisfies Logbook,
      200,
      refresh ? { "X-Renew": "1" } : {},
    );
  }

  private canEdit(id: string, revision: number, member: string) {
    const row = this.sql
      .exec<{ author: string; revision: number }>(
        "SELECT author, revision FROM entries WHERE id = ?",
        id,
      )
      .toArray()[0];
    if (!row) return problem(404, "This entry was removed.");
    if (row.author !== member)
      return problem(403, "Only the person who logged this can change it.");
    if (row.revision !== revision)
      return problem(
        409,
        "This entry changed in another tab. Close it and reopen it to edit the latest version.",
      );
  }

  // A phone may lose the response after the write committed. Only acknowledge
  // a retry when this same author saved the exact result at the expected revision.
  private saved(author: string, draft: Draft, revision: number) {
    return (
      this.sql
        .exec(
          "SELECT 1 FROM entries WHERE id = ? AND author = ? AND revision = ? AND at = ? AND feed IS ? AND change IS ? AND note = ?",
          draft.id,
          author,
          revision,
          draft.at,
          draft.feed,
          draft.change,
          draft.note,
        )
        .toArray().length > 0
    );
  }

  save(key: string, draft: Draft | Edit) {
    const author = this.session(key)?.member;
    const settings = this.settings;
    if (!author || !settings) return locked();
    const { id, at, feed, change, note } = draft;
    const day = clockAt(at, settings.zone).day;
    if (at > Date.now() + 60_000 || day > clockAt(Date.now(), settings.zone).day) {
      return problem(400, "Choose a time that has already passed.");
    }
    if ("revision" in draft) {
      const denied = this.canEdit(id, draft.revision, author);
      if (denied) {
        if (denied.status === 409 && this.saved(author, draft, draft.revision + 1))
          return new Response(null, { status: 204 });
        return denied;
      }
      this.sql.exec(
        "UPDATE entries SET at = ?, day = ?, feed = ?, change = ?, note = ?, revision = revision + 1 WHERE id = ?",
        at,
        day,
        feed,
        change,
        note,
        id,
      );
    } else {
      // The sheet keeps its UUID on retry if the acknowledgement was lost.
      const inserted = this.sql.exec(
        "INSERT INTO entries (id,author,at,day,feed,change,note) VALUES (?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING",
        id,
        author,
        at,
        day,
        feed,
        change,
        note,
      ).rowsWritten;
      if (!inserted) {
        if (this.saved(author, draft, 1)) return new Response(null, { status: 204 });
        return problem(409, "This entry was already saved. Reopen it to make changes.");
      }
    }
    this.notify();
    return new Response(null, { status: 204 });
  }

  remove(key: string, { id, revision }: Removal) {
    const author = this.session(key)?.member;
    if (!author) return locked();
    const denied = this.canEdit(id, revision, author);
    if (denied) return denied;
    this.sql.exec("DELETE FROM entries WHERE id = ?", id);
    this.notify();
    return new Response(null, { status: 204 });
  }

  // The Worker forwards only authenticated upgrade requests. The socket is
  // just an invalidation signal. Every read still requires a valid session.
  fetch(request: Request) {
    const key = request.headers.get("X-Session");
    if (!key || !this.session(key)?.member) return locked();
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server, [key]);
    return new Response(null, { status: 101, webSocket: client });
  }

  webSocketMessage(socket: WebSocket) {
    socket.close(1008, "Read only");
  }

  private notify() {
    for (const socket of this.ctx.getWebSockets()) {
      try {
        socket.send("refresh");
      } catch {
        // A disconnected phone will read a fresh snapshot when it returns.
      }
    }
  }
}
