import { DurableObject } from "cloudflare:workers";
import { parse } from "valibot";
import { avatarSchema } from "../shared/avatar";
import { clockAt, shift } from "../shared/date";
import {
  defaultLanguage,
  languageSchema,
  type Draft,
  type Edit,
  type Entry,
  type HouseholdMember,
  type Logbook,
  type PermissionChange,
  type Profile,
  type Removal,
  type Role,
} from "../shared/model";
import { DAY_MS, pinHash, PROFILE_MINUTES, SESSION_DAYS } from "./auth";
import type { Challenge, Proof } from "../shared/passkey";
import { challenge, passkeyTables, protectedProfile, verifyPasskey } from "./passkeys";
import { json, locked, problem } from "./http";

type Settings = {
  zone: string;
  salt: Uint8Array<ArrayBuffer>;
  hash: ArrayBuffer;
  owner?: string;
};
type Session = { member: string | null; expires: number };

type StoredMember = { id: string; name: string; avatar: string };
type StoredHouseholdMember = StoredMember & {
  isEditor: number;
  entries: number;
  lastAt: number | null;
};
type Stored<T> = Omit<T, "avatar"> & { avatar: string };

function withPortrait<T extends { avatar: string }>(row: T) {
  const { avatar, ...rest } = row;
  return { ...rest, avatar: parse(avatarSchema, JSON.parse(avatar)) };
}

const schema = `
  CREATE TABLE IF NOT EXISTS members (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, avatar TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS editors (
    member TEXT PRIMARY KEY REFERENCES members(id)
  );
  CREATE TABLE IF NOT EXISTS sessions (
    key TEXT PRIMARY KEY, member TEXT REFERENCES members(id), expires INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS remembered (
    device TEXT NOT NULL, member TEXT NOT NULL REFERENCES members(id), expires INTEGER NOT NULL,
    PRIMARY KEY(device, member)
  );
  ${passkeyTables}
  CREATE TABLE IF NOT EXISTS entries (
    id TEXT PRIMARY KEY, author TEXT NOT NULL REFERENCES members(id),
    at INTEGER NOT NULL, day TEXT NOT NULL, feed TEXT, change TEXT, note TEXT NOT NULL,
    revision INTEGER NOT NULL DEFAULT 1
  );
  CREATE TABLE IF NOT EXISTS entry_edits (
    entry TEXT PRIMARY KEY REFERENCES entries(id) ON DELETE CASCADE,
    editor TEXT NOT NULL REFERENCES members(id)
  );
  CREATE INDEX IF NOT EXISTS on_day ON entries(day, at);
  CREATE INDEX IF NOT EXISTS by_author ON entries(author, at);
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
    this.sql.exec("DELETE FROM remembered WHERE expires <= ?", Date.now());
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

  // The session authorizes the write. This optional precondition only rejects
  // stale tabs, including setup forms opened before another tab signed in.
  private writer(key: string, expected?: string) {
    const session = this.session(key);
    if (session && expected !== undefined && expected !== (session.member ?? "new"))
      return problem(409, "profileChanged");
    return session;
  }

  private renew(key: string, member: string) {
    this.sql.exec(
      "UPDATE sessions SET member = ?, expires = ? WHERE key = ?",
      member,
      Date.now() + SESSION_DAYS * DAY_MS,
      key,
    );
  }

  private ownerId(): string | undefined {
    const settings = this.settings;
    if (!settings) return undefined;
    if (settings.owner) return settings.owner;
    // Backfill households created before explicit ownership existed.
    const first = this.sql
      .exec<{ id: string }>("SELECT id FROM members ORDER BY rowid ASC LIMIT 1")
      .toArray()[0]?.id;
    if (first) this.ctx.storage.kv.put("settings", { ...settings, owner: first });
    return first;
  }

  private roleOf(member: string): Role {
    if (member === this.ownerId()) return "owner";
    const editor =
      this.sql.exec("SELECT 1 FROM editors WHERE member = ?", member).toArray().length > 0;
    return editor ? "editor" : "viewer";
  }

  private canEditAny(member: string) {
    const role = this.roleOf(member);
    return role === "owner" || role === "editor";
  }

  profile(key: string, profile: Profile, expected?: string) {
    const session = this.writer(key, expected);
    if (session instanceof Response) return session;
    if (!session) return locked();
    const member = session.member ?? crypto.randomUUID();
    this.ctx.storage.transactionSync(() => {
      const isFirst = !this.ownerId();
      this.sql.exec(
        "INSERT INTO members (id, name, avatar) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET name = excluded.name, avatar = excluded.avatar",
        member,
        profile.name,
        JSON.stringify(profile.avatar),
      );
      if (isFirst && this.settings) {
        this.ctx.storage.kv.put("settings", { ...this.settings, owner: member });
      }
      // Older clients omit the preference. A rename must not reset it.
      if (profile.language !== undefined)
        this.ctx.storage.kv.put("language:" + member, profile.language);
      this.renew(key, member);
    });
    this.notify();
    return new Response(null, { status: 204 });
  }

  setPermission(key: string, change: PermissionChange, expected?: string) {
    const session = this.writer(key, expected);
    if (session instanceof Response) return session;
    if (!session?.member || !this.settings) return locked();
    const owner = this.ownerId();
    if (session.member !== owner) return problem(403, "ownerOnly");
    if (change.id === owner) return problem(400, "invalidDetails");
    const exists =
      this.sql.exec("SELECT 1 FROM members WHERE id = ?", change.id).toArray().length > 0;
    if (!exists) return problem(404, "notFound");
    if (change.role === "editor") {
      this.sql.exec("INSERT OR IGNORE INTO editors (member) VALUES (?)", change.id);
    } else {
      this.sql.exec("DELETE FROM editors WHERE member = ?", change.id);
    }
    this.notify();
    return new Response(null, { status: 204 });
  }

  async changePin(key: string, pin: string, expected?: string) {
    const session = this.writer(key, expected);
    if (session instanceof Response) return session;
    if (!session?.member || !this.settings) return locked();
    if (session.member !== this.ownerId()) return problem(403, "ownerOnly");
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const hash = await pinHash(pin, salt);
    // Re-check after awaiting PBKDF2 in case the session signed out.
    const after = this.writer(key, expected);
    if (after instanceof Response) return after;
    if (!after?.member || !this.settings) return locked();
    if (after.member !== this.ownerId()) return problem(403, "ownerOnly");
    this.ctx.storage.transactionSync(() => {
      const current = this.settings;
      if (!current) return;
      this.ctx.storage.kv.put("settings", { ...current, salt, hash });
      this.sql.exec("DELETE FROM sessions WHERE member IS NULL");
    });
    return new Response(null, { status: 204 });
  }

  logout(key: string, device: string | null, remember: boolean, expected?: string) {
    const session = this.writer(key, expected);
    if (session instanceof Response) return session;
    const member = session?.member;
    if (member && device) {
      if (remember) {
        this.sql.exec(
          "INSERT OR REPLACE INTO remembered (device, member, expires) VALUES (?, ?, ?)",
          device,
          member,
          Date.now() + SESSION_DAYS * DAY_MS,
        );
      } else {
        this.sql.exec("DELETE FROM remembered WHERE device = ? AND member = ?", device, member);
      }
    }
    if (this.settings) this.sql.exec("DELETE FROM sessions WHERE key = ?", key);
    for (const socket of this.ctx.getWebSockets(key)) socket.close(1000, "Signed out");
    return Boolean(member && remember);
  }

  private remembers(device: string | null, member: string) {
    return (
      device &&
      this.sql
        .exec(
          "SELECT 1 FROM remembered WHERE device = ? AND member = ? AND expires > ?",
          device,
          member,
          Date.now(),
        )
        .toArray().length > 0
    );
  }

  returnToProfile(key: string, device: string | null, member: string, forget: boolean) {
    // Only a fresh, PIN-authorized session can pick an identity. A public
    // author ID or a device cookie on its own is never sufficient.
    if (this.session(key)?.member !== null) return locked();
    if (!this.remembers(device, member)) return problem(403, "notRemembered");
    if (forget) {
      this.sql.exec("DELETE FROM remembered WHERE device = ? AND member = ?", device, member);
    } else {
      if (protectedProfile(this.sql, member)) return problem(403, "passkeyRequired");
      this.renew(key, member);
    }
    return new Response(null, { status: 204 });
  }

  challenge(
    key: string,
    device: string | null,
    request: Challenge,
    origin: string,
    slug: string,
    expected?: string,
  ) {
    const session = this.writer(key, expected);
    if (session instanceof Response) return session;
    if (!session) return locked();
    if (request.action === "resume") {
      if (session.member) return locked();
      if (request.id && !this.remembers(device, request.id)) return problem(403, "notRemembered");
      return challenge(this.sql, key, request.action, request.id ?? null, origin, slug);
    }
    if (!session.member) return locked();
    return challenge(this.sql, key, request.action, session.member, origin, slug);
  }

  async verify(key: string, proof: Proof, origin: string) {
    if (!this.session(key)) return locked();
    const result = await verifyPasskey(
      this.sql,
      key,
      proof,
      origin,
      (member) => this.session(key)?.member === member,
    );
    if (result instanceof Response) return result;
    if (result.action === "resume") this.renew(key, result.member);
    else this.notify();
    return new Response(null, { status: 204 });
  }

  private preferences(id: string) {
    const language = this.ctx.storage.kv.get("language:" + id);
    return {
      language: language === undefined ? defaultLanguage : parse(languageSchema, language),
      passkey: protectedProfile(this.sql, id),
    };
  }

  snapshot(
    key: string,
    requested: string | null,
    viewer?: { device: string | null; household?: boolean },
  ) {
    const settings = this.settings;
    const session = this.session(key);
    if (!settings || !session) return locked();
    if (!session.member) {
      if (!viewer) return json({ state: "profile" });
      const remembered = viewer.device
        ? this.sql
            .exec<StoredMember>(
              `SELECT m.* FROM members m JOIN remembered r ON m.id = r.member
         WHERE r.device = ? AND r.expires > ? ORDER BY r.expires DESC`,
              viewer.device,
              Date.now(),
            )
            .toArray()
            .map((row) => ({ ...withPortrait(row), ...this.preferences(row.id) }))
        : [];
      const hasPasskeys = this.sql.exec("SELECT 1 FROM passkeys LIMIT 1").toArray().length > 0;
      return json({ state: "profile", remembered, hasPasskeys });
    }
    const { zone } = settings;
    const today = clockAt(Date.now(), zone).day;
    const end = requested && requested < today ? requested : today;
    const me = withPortrait(
      this.sql.exec<StoredMember>("SELECT * FROM members WHERE id = ?", session.member).one(),
    );
    const entries = this.sql
      .exec<Stored<Entry>>(
        `SELECT e.id, e.author, e.at, e.day, e.feed, e.change, e.note, e.revision, m.name, m.avatar
        FROM entries AS e JOIN members AS m ON e.author = m.id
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
    // Older Home Screen builds validate earlier snapshots strictly.
    if (viewer) Object.assign(me, this.preferences(session.member));
    let members: HouseholdMember[] | undefined;
    if (viewer?.household) {
      const owner = this.ownerId();
      Object.assign(me, { role: this.roleOf(session.member) });
      members = this.sql
        .exec<StoredHouseholdMember>(
          `SELECT m.id, m.name, m.avatar,
                  CASE WHEN ed.member IS NOT NULL THEN 1 ELSE 0 END AS isEditor,
                  COUNT(e.id) AS entries,
                  MAX(e.at) AS lastAt
           FROM members AS m
           LEFT JOIN editors AS ed ON ed.member = m.id
           LEFT JOIN entries AS e ON e.author = m.id
           GROUP BY m.id
           ORDER BY CASE WHEN m.id = ? THEN 0 WHEN ed.member IS NOT NULL THEN 1 ELSE 2 END, m.rowid ASC`,
          owner ?? "",
        )
        .toArray()
        .map(({ isEditor, ...row }) => ({
          ...withPortrait(row),
          role: row.id === owner ? "owner" : isEditor ? "editor" : "viewer",
        }));
    }
    const refresh = session.expires < Date.now() + (SESSION_DAYS - 1) * DAY_MS;
    if (refresh) this.renew(key, session.member);
    const body: Logbook = members
      ? { state: "ready", me, zone, today, end, entries, ...latest, members }
      : { state: "ready", me, zone, today, end, entries, ...latest };
    return json(body, 200, refresh ? { "X-Renew": "1" } : {});
  }

  private canEdit(id: string, revision: number, member: string) {
    const row = this.sql
      .exec<{ author: string; revision: number }>(
        "SELECT author, revision FROM entries WHERE id = ?",
        id,
      )
      .toArray()[0];
    if (!row) return problem(404, "removed");
    if (row.author !== member && !this.canEditAny(member)) return problem(403, "authorOnly");
    if (row.revision !== revision) return problem(409, "stale");
  }

  // A phone may lose the response after the write committed. Only acknowledge
  // a retry when this same member saved the exact result at the expected revision.
  private saved(actor: string, draft: Draft, revision: number) {
    const sql =
      revision === 1
        ? "SELECT 1 FROM entries WHERE id = ? AND author = ? AND revision = ? AND at = ? AND feed IS ? AND change IS ? AND note = ?"
        : `SELECT 1 FROM entries AS e LEFT JOIN entry_edits AS ee ON ee.entry = e.id
           WHERE e.id = ? AND COALESCE(ee.editor, e.author) = ? AND e.revision = ? AND e.at = ? AND e.feed IS ? AND e.change IS ? AND e.note = ?`;
    return (
      this.sql
        .exec(sql, draft.id, actor, revision, draft.at, draft.feed, draft.change, draft.note)
        .toArray().length > 0
    );
  }

  save(key: string, draft: Draft | Edit, expected?: string) {
    const session = this.writer(key, expected);
    if (session instanceof Response) return session;
    const author = session?.member;
    const settings = this.settings;
    if (!author || !settings) return locked();
    const { id, at, feed, change, note } = draft;
    const day = clockAt(at, settings.zone).day;
    if (at > Date.now() + 60_000 || day > clockAt(Date.now(), settings.zone).day) {
      return problem(400, "future");
    }
    if ("revision" in draft) {
      const denied = this.canEdit(id, draft.revision, author);
      if (denied) {
        if (denied.status === 409 && this.saved(author, draft, draft.revision + 1))
          return new Response(null, { status: 204 });
        return denied;
      }
      this.ctx.storage.transactionSync(() => {
        this.sql.exec(
          "UPDATE entries SET at = ?, day = ?, feed = ?, change = ?, note = ?, revision = revision + 1 WHERE id = ?",
          at,
          day,
          feed,
          change,
          note,
          id,
        );
        this.sql.exec(
          "INSERT OR REPLACE INTO entry_edits (entry, editor) VALUES (?, ?)",
          id,
          author,
        );
      });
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
        return problem(409, "duplicate");
      }
    }
    this.notify();
    return new Response(null, { status: 204 });
  }

  remove(key: string, { id, revision }: Removal, expected?: string) {
    const session = this.writer(key, expected);
    if (session instanceof Response) return session;
    const author = session?.member;
    if (!author) return locked();
    const denied = this.canEdit(id, revision, author);
    if (denied) return denied;
    this.ctx.storage.transactionSync(() => {
      this.sql.exec("DELETE FROM entry_edits WHERE entry = ?", id);
      this.sql.exec("DELETE FROM entries WHERE id = ?", id);
    });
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
