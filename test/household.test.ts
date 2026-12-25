import { exports } from "cloudflare:workers";
import { evictDurableObject, runInDurableObject } from "cloudflare:test";
import { portrait } from "./portrait";
import type { AvatarDesign } from "crayons.css";
import type { Avatar } from "../shared/avatar";
import { describe, expect, expectTypeOf, it } from "vitest";
import { parse } from "valibot";
import { authSchema, stateSchema, type Draft, type Logbook } from "../shared/model";
import { clockAt, shift } from "../shared/date";

const origin = "https://example.test";
const pin = "04201";
const zone = "America/New_York";
let ip = 1;

class Browser {
  cookie = "";
  slug = "";
  address = "192.0.2." + ip++;

  get path() {
    return "/api/h/" + this.slug;
  }

  async request(
    path: string,
    method = "GET",
    body?: unknown,
    headers: Record<string, string> = {},
  ) {
    const response = await exports.default.fetch(origin + path, {
      method,
      headers: {
        Origin: origin,
        "Content-Type": "application/json",
        Cookie: this.cookie,
        "CF-Connecting-IP": this.address,
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const session = response.headers
      .getSetCookie()
      .find((line) => line.startsWith("__Host-sh-") && !line.startsWith("__Host-sh-last="));
    if (session) this.cookie = session.split(";")[0]!;
    return response;
  }

  async create(code = pin) {
    const res = await this.request("/api/households", "POST", { pin: code, confirm: code, zone });
    expect(res.status, await res.clone().text()).toBe(200);
    this.slug = parse(authSchema, await res.json()).slug;
    return res;
  }

  async join(slug: string, code = pin) {
    this.slug = slug;
    return this.request(this.path + "/unlock", "POST", { pin: code });
  }

  async profile(name: string, avatar = portrait) {
    const res = await this.request(this.path + "/profile", "PUT", { name, avatar });
    expect(res.status, await res.clone().text()).toBe(204);
    return res;
  }

  async log(end?: string): Promise<Logbook> {
    const res = await this.request(this.path + (end ? "?end=" + end : ""));
    expect(res.status, await res.clone().text()).toBe(200);
    expect(res.headers.get("cache-control")).toContain("no-store");
    const value = parse(stateSchema, await res.json());
    if (value.state !== "ready") throw new Error("Expected a logbook");
    return value;
  }

  write(body: unknown, method = "POST") {
    return this.request(this.path + "/entries", method, body);
  }
}

function event(overrides: Partial<Draft> = {}): Draft {
  return {
    id: crypto.randomUUID(),
    at: Date.now() - 300_000,
    feed: "feed",
    change: "wet",
    note: "",
    ...overrides,
  };
}

async function owner() {
  const browser = new Browser();
  await browser.create();
  await browser.profile("Matt");
  return browser;
}

describe("Households", () => {
  it("checks the PIN and confirmation, zone, content type, length and request origin", async () => {
    const a = new Browser();
    const path = "/api/households";
    for (const bad of ["123", "1234567", "1a23", " 0011", 1234]) {
      expect((await a.request(path, "POST", { pin: bad, confirm: bad, zone })).status).toBe(400);
    }
    expect((await a.request(path, "POST", { pin, confirm: "1234", zone })).status).toBe(400);
    expect((await a.request(path, "POST", { pin, confirm: pin, zone: "Nowhere" })).status).toBe(
      400,
    );
    expect(
      (await a.request(path, "POST", { pin, confirm: pin, zone }, { "Content-Type": "text/plain" }))
        .status,
    ).toBe(415);
    expect(
      (
        await a.request(
          path,
          "POST",
          { pin, confirm: pin, zone },
          { Origin: "https://invalid.test" },
        )
      ).status,
    ).toBe(403);
    expect((await a.request(path, "POST", "x".repeat(10_000))).status).toBe(413);
  });

  it("accepts both PIN lengths including leading zeros and keeps lookalike names separate", async () => {
    for (const code of ["0001", "000012"]) {
      const a = new Browser(),
        b = new Browser();
      await a.create(code);
      await a.profile("Matt");
      expect((await b.join(a.slug, code)).status).toBe(200);
      await b.profile("Matt");
      expect((await a.log()).me.id).not.toBe((await b.log()).me.id);
      const entry = event();
      await a.write(entry);
      expect((await b.write({ ...entry, revision: 1 }, "PUT")).status).toBe(403);
    }
  });

  it("rate limits repeated PIN submissions per household even from different addresses", async () => {
    const a = await owner();
    let hit = false;
    for (let i = 0; i < 14; i++) {
      const attempt = await new Browser().join(a.slug, "0000");
      if (attempt.status === 429) {
        expect(attempt.headers.get("Retry-After")).toBe("10");
        hit = true;
        break;
      }
      expect(attempt.status).toBe(401);
    }
    expect(hit).toBe(true);
    expect((await a.log()).me.name).toBe("Matt");
  });

  it("expires sessions and refuses invalid or forged entries", async () => {
    const a = await owner(),
      draft = event();
    for (const body of [
      { ...draft, id: 1 },
      { ...draft, author: crypto.randomUUID() },
      { ...draft, revision: 2 },
      { ...draft, feed: "other" },
      { ...draft, feed: null, change: null, note: "  " },
      { ...draft, note: "x".repeat(1001) },
      { ...draft, at: Date.now() + 600_000 },
    ])
      expect((await a.write(body)).status).toBe(400);
    expect((await a.request(a.path + "?end=2026-02-30")).status).toBe(400);
    expect(
      (await a.request(a.path + "/profile", "PUT", { name: " ", avatar: portrait })).status,
    ).toBe(400);
    expect((await a.request(a.path + "/profile", "PUT", { name: "Nina", avatar: -1 })).status).toBe(
      400,
    );
    expect((await a.log()).entries).toHaveLength(0);
    await runInDurableObject(exports.Household.getByName(a.slug), (_, ctx) => {
      ctx.storage.sql.exec("UPDATE sessions SET expires = ?", Date.now() - 1);
    });
    expect((await a.request(a.path)).status).toBe(401);
    expect((await a.write(draft)).status).toBe(401);
  });
  it("round-trips Crayons portraits and refuses invalid or extra traits", async () => {
    expectTypeOf<Avatar>().branded.toEqualTypeOf<AvatarDesign>();
    const a = await owner();
    await a.write(event());
    const before = await a.log();
    expect(before.me.avatar).toEqual(portrait);
    const after = {
      ...portrait,
      face: "broad",
      hair: "sweptCurls",
      beard: "chops",
      brows: "arched",
      mouth: "braces",
      shirt: "pinstripe",
      hairColor: "softBlack",
      glasses: "amber",
    } satisfies Avatar;
    await a.profile("Matt", after);
    await evictDurableObject(exports.Household.getByName(a.slug));
    const log = await a.log();
    expect(log.me.avatar).toEqual(after);
    expect(log.entries[0]?.avatar).toEqual(after);
    for (const avatar of [
      {},
      3,
      { ...portrait, hair: "unknown" },
      { ...portrait, shirt: "unknown" },
      { ...portrait, glasses: "unknown" },
      { ...portrait, brows: "unknown" },
      { ...portrait, background: "url(x)" },
      { ...portrait, src: "https://example.test" },
    ]) {
      expect((await a.request(a.path + "/profile", "PUT", { name: "Nina", avatar })).status).toBe(
        400,
      );
    }
    expect((await a.log()).me).toEqual(log.me);
  });
  it("keeps the log private until PIN and profile, with separate durable sessions", async () => {
    const a = new Browser();
    const first = await a.create();
    expect(first.headers.get("Set-Cookie")).toContain(
      "HttpOnly; SameSite=Lax; Secure; Max-Age=1200",
    );
    expect(await (await a.request(a.path)).json()).toEqual({ state: "profile" });
    expect((await a.write(event())).status).toBe(401);
    const saved = await a.profile("Matt");
    const cookies = saved.headers.getSetCookie();
    expect(cookies[0]).toContain("Max-Age=34560000");
    expect(cookies[1]).toContain("__Host-sh-last=" + a.slug);
    const b = new Browser();
    expect((await b.request(a.path)).status).toBe(401);
    expect((await b.join(a.slug, "0000")).status).toBe(401);
    expect((await b.join(a.slug)).status).toBe(200);
    await b.profile("Nina");
    expect((await b.log()).me.name).toBe("Nina");
    expect((await a.log()).me.name).toBe("Matt");
    const other = await owner();
    expect((await b.request(other.path)).status).toBe(401);
    const old = b.cookie;
    expect((await b.request(b.path + "/logout", "POST", {})).status).toBe(204);
    expect((await b.request(b.path, "GET", undefined, { Cookie: old })).status).toBe(401);
  });

  it("shares one combined entry, handles retries, and keeps authorship through changes", async () => {
    const a = await owner(),
      b = new Browser();
    await b.join(a.slug);
    await b.profile("Aunt Dee");
    const draft = event({ feed: "breast", change: "both", note: "Slept after." });
    const responses = await Promise.all([a.write(draft), a.write(draft)]);
    expect(responses.map((r) => r.status)).toEqual([204, 204]);
    const state = await b.log();
    expect(state.entries).toHaveLength(1);
    expect(state.entries[0]).toMatchObject({ ...draft, name: "Matt", revision: 1 });
    expect(state.lastChange).toBe(draft.at);
    expect(state.lastFeed).toBe(draft.at);
    const edit = { ...draft, note: "Updated", revision: 1 };
    expect((await b.write(edit, "PUT")).status).toBe(403);
    expect((await b.write({ id: draft.id, revision: 1 }, "DELETE")).status).toBe(403);
    expect((await a.write(edit, "PUT")).status).toBe(204);
    expect((await a.write(edit, "PUT")).status).toBe(204);
    expect((await b.write(edit, "PUT")).status).toBe(403);
    expect((await a.write({ ...edit, note: "Race" }, "PUT")).status).toBe(409);
    expect((await a.write(draft)).status).toBe(409);
    expect((await b.log()).entries[0]).toMatchObject({ note: "Updated", revision: 2 });
    expect((await a.write({ id: draft.id, revision: 2 }, "DELETE")).status).toBe(204);
    expect((await b.log()).entries).toEqual([]);
  });

  it("requires both a remembered device and a fresh PIN to restore authorship", async () => {
    const a = await owner();
    const id = (await a.log()).me.id;
    const entry = event();
    await a.write(entry);
    const before = a.cookie;
    const signedOut = await a.request(a.path + "/logout?remember=1", "POST", {});
    const cookie = signedOut.headers
      .getSetCookie()
      .find((line) => line.startsWith("__Host-sh-device-"));
    expect(cookie).toContain("HttpOnly; SameSite=Lax; Secure; Max-Age=34560000");
    const device = cookie!.split(";")[0]!;
    expect(device).not.toContain(id);
    const path = a.path + "?include=profile";
    const headers = { Cookie: device };
    expect((await a.request(path, "GET", undefined, { Cookie: before })).status).toBe(401);
    expect((await a.request(path, "GET", undefined, headers)).status).toBe(401);
    expect((await a.request(a.path + "/resume", "POST", { id }, headers)).status).toBe(401);

    const b = new Browser();
    await b.join(a.slug);
    expect(await (await b.request(path)).json()).toMatchObject({
      state: "profile",
      remembered: [],
    });
    for (const action of ["resume", "forget"])
      expect((await b.request(b.path + "/" + action, "POST", { id })).status).toBe(403);

    await a.join(a.slug);
    a.cookie += "; " + device;
    const preview = await (await a.request(path)).json();
    expect(preview).toMatchObject({ state: "profile", remembered: [{ id, name: "Matt" }] });
    expect(preview).not.toHaveProperty("entries");
    expect((await a.request(a.path + "/resume", "POST", { id: crypto.randomUUID() })).status).toBe(
      403,
    );
    expect((await a.request(a.path + "/resume", "POST", { id })).status).toBe(204);
    expect((await a.log()).me.id).toBe(id);
    expect((await a.write({ ...entry, revision: 1, note: "Back" }, "PUT")).status).toBe(204);
    a.cookie += "; " + device;
    expect((await a.request(a.path + "/resume", "POST", { id })).status).toBe(401);
    await a.request(a.path + "/logout", "POST", {});
    await a.join(a.slug);
    a.cookie += "; " + device;
    expect((await a.request(a.path + "/resume", "POST", { id })).status).toBe(403);
  });

  it("refuses writes from a tab that still shows another member", async () => {
    const a = await owner();
    const b = new Browser();
    await b.join(a.slug);
    await b.profile("Dee");
    const stale = { "X-Expected-Member": (await b.log()).me.id };
    const active = { "X-Expected-Member": (await a.log()).me.id };
    const entry = event();
    expect((await a.request(a.path + "/entries", "POST", entry, stale)).status).toBe(409);
    expect((await a.request(a.path + "/entries", "POST", entry, active)).status).toBe(204);
    const update = { ...entry, note: "Wrong tab", revision: 1 };
    expect((await a.request(a.path + "/entries", "PUT", update, stale)).status).toBe(409);
    expect(
      (await a.request(a.path + "/entries", "DELETE", { id: entry.id, revision: 1 }, stale)).status,
    ).toBe(409);
    expect(
      (await a.request(a.path + "/profile", "PUT", { name: "Dee", avatar: portrait }, stale))
        .status,
    ).toBe(409);
    expect(
      (await a.request(a.path + "/challenge", "POST", { action: "register" }, stale)).status,
    ).toBe(409);
    const signout = await a.request(a.path + "/logout?remember=1", "POST", {}, stale);
    expect(signout.status).toBe(409);
    expect(signout.headers.getSetCookie()).toEqual([]);
    expect(await signout.json()).toMatchObject({ code: "profileChanged" });
    expect(
      (await a.request(a.path + "/logout", "POST", {}, { "X-Expected-Member": "bad" })).status,
    ).toBe(400);
    expect(await a.log()).toMatchObject({
      me: { name: "Matt" },
      entries: [{ id: entry.id, note: "" }],
    });
  });

  it("scopes passkey requests to the session and consumes each challenge once", async () => {
    const a = await owner();
    const b = new Browser();
    await b.join(a.slug);
    const options = a.path + "/challenge",
      verify = a.path + "/passkey";
    expect((await b.request(options, "POST", { action: "register" })).status).toBe(401);
    expect((await a.request(options, "POST", { action: "resume" })).status).toBe(401);
    const added = await a.request(options, "POST", { action: "register" });
    expect(await added.json()).toMatchObject({
      rp: { id: "example.test" },
      authenticatorSelection: { residentKey: "required", userVerification: "required" },
    });
    const proof = {
      action: "register",
      credential: {
        type: "public-key",
        id: "AA",
        rawId: "AA",
        response: { clientDataJSON: "AA", attestationObject: "AA" },
        clientExtensionResults: {},
      },
    };
    expect((await b.request(verify, "POST", proof)).status).toBe(400);
    expect((await a.request(verify, "POST", proof)).status).toBe(403);
    const repeated = await a.request(verify, "POST", proof);
    expect(await repeated.json()).toMatchObject({ code: "challengeExpired" });
    expect(
      (await a.request(options, "POST", { action: "register", id: crypto.randomUUID() })).status,
    ).toBe(400);
    const second = await a.request(options, "POST", { action: "register" });
    await second.json();
    await runInDurableObject(exports.Household.getByName(a.slug), (_, ctx) => {
      ctx.storage.sql.exec("UPDATE challenges SET expires = ?", Date.now() - 1);
    });
    expect(await (await a.request(verify, "POST", proof)).json()).toMatchObject({
      code: "challengeExpired",
    });
    expect(await (await a.request(a.path + "?include=profile")).json()).toMatchObject({
      me: { passkey: false },
    });
  });

  it("keeps language private to each member across edits, eviction and older clients", async () => {
    const a = await owner();
    const b = new Browser();
    await b.join(a.slug);
    const readLanguage = async (person: Browser) => {
      const response = await person.request(person.path + "?include=profile");
      const state = parse(stateSchema, await response.json());
      return state.state === "ready" ? state.me.language : null;
    };
    const update = (language: unknown) =>
      b.request(b.path + "/profile", "PUT", { name: "Matt", avatar: portrait, language });

    expect(await readLanguage(a)).toBe("en");
    expect(await readLanguage(b)).toBeNull();
    expect((await update("es")).status).toBe(204);
    expect(await readLanguage(b)).toBe("es");
    expect((await b.write(event({ note: "Dormido" }))).status).toBe(204);
    for (const language of ["de", "ru-RU", "", null, 0, ["fr"]]) {
      const invalid = await update(language);
      expect(invalid.status).toBe(400);
      expect(await invalid.json()).toMatchObject({ code: "invalidDetails" });
    }
    expect(await readLanguage(b)).toBe("es");
    expect((await update("ru")).status).toBe(204);
    await b.profile("Nina");
    await evictDurableObject(exports.Household.getByName(a.slug));
    expect(await readLanguage(b)).toBe("ru");
    expect(await readLanguage(a)).toBe("en");
    const log = await a.log();
    expect(log.entries[0]).toMatchObject({ name: "Nina", note: "Dormido" });
    expect(log.entries[0]).not.toHaveProperty("language");
    expect((await update("en")).status).toBe(204);
    expect(await readLanguage(b)).toBe("en");
  });

  it("persists after eviction, uses the home time zone and limits the visible week", async () => {
    const a = await owner();
    const at = Date.parse("2025-04-09T03:04:00Z");
    const draft = event({ at });
    await a.write(draft);
    const stub = exports.Household.getByName(a.slug);
    await runInDurableObject(stub, (_, ctx) => {
      expect(ctx.storage.sql.exec("SELECT day FROM entries").one().day).toBe("2025-04-08");
      expect(ctx.storage.sql.exec("SELECT key FROM sessions").one().key).not.toBe(
        a.cookie.split("=")[1],
      );
    });
    await evictDurableObject(stub);
    expect((await a.log("2025-04-14")).entries[0]).toMatchObject(draft);
    expect((await a.log("2025-04-15")).entries).toEqual([]);
    expect((await a.log()).lastFeed).toBe(at);
    const today = clockAt(Date.now(), zone).day;
    expect((await a.log(shift(today, 2))).end).toBe(today);
  });

  it("lists household members, backfills ownership, and lets the owner grant and revoke edit permission", async () => {
    const a = await owner();
    const b = new Browser();
    await (await b.join(a.slug)).text();
    await b.profile("Nina");
    const c = new Browser();
    await (await c.join(a.slug)).text();
    await c.profile("Dee");

    const household = async (person: Browser) => {
      const res = await person.request(person.path + "?include=household");
      expect(res.status, await res.clone().text()).toBe(200);
      const state = parse(stateSchema, await res.json());
      if (state.state !== "ready") throw new Error("Expected ready state");
      return state;
    };

    // Older include modes must not receive household-only fields.
    const legacy = await (await a.request(a.path + "?include=profile")).json();
    expect(legacy).not.toHaveProperty("members");
    expect((legacy as { me: Record<string, unknown> }).me).not.toHaveProperty("role");

    const draft = event({ note: "Morning feed" });
    expect((await a.write(draft)).status).toBe(204);
    const ninaEntry = event({ note: "Nina note" });
    expect((await b.write(ninaEntry)).status).toBe(204);

    const stateA = await household(a);
    const stateB = await household(b);
    const stateC = await household(c);
    expect(stateA.me.role).toBe("owner");
    expect(stateB.me.role).toBe("viewer");
    expect(stateC.me.role).toBe("viewer");
    expect(stateA.members).toHaveLength(3);
    expect(stateA.members?.map((m) => [m.name, m.role, m.entries])).toEqual([
      ["Matt", "owner", 1],
      ["Nina", "viewer", 1],
      ["Dee", "viewer", 0],
    ]);
    // Other members must not leak private language or passkey flags.
    for (const member of stateA.members ?? []) {
      expect(member).not.toHaveProperty("language");
      expect(member).not.toHaveProperty("passkey");
    }

    // Owner can edit another member's entry directly.
    expect(
      (await a.write({ ...ninaEntry, note: "Owner fixed time", revision: 1 }, "PUT")).status,
    ).toBe(204);
    expect((await household(a)).entries.find((e) => e.id === ninaEntry.id)).toMatchObject({
      author: stateB.me.id,
      name: "Nina",
      note: "Owner fixed time",
      revision: 2,
    });

    // Non-owners cannot change permissions, and owner cannot demote themselves or edit unknown members.
    const nonOwner = await b.request(b.path + "/permissions", "PUT", {
      id: stateC.me.id,
      role: "editor",
    });
    expect(nonOwner.status).toBe(403);
    expect(await nonOwner.json()).toMatchObject({ code: "ownerOnly" });

    const selfDemote = await a.request(a.path + "/permissions", "PUT", {
      id: stateA.me.id,
      role: "viewer",
    });
    expect(selfDemote.status).toBe(400);
    expect(await selfDemote.json()).toMatchObject({ code: "invalidDetails" });

    const unknownMember = await a.request(a.path + "/permissions", "PUT", {
      id: crypto.randomUUID(),
      role: "editor",
    });
    expect(unknownMember.status).toBe(404);
    expect(await unknownMember.json()).toMatchObject({ code: "notFound" });

    const staleTab = await a.request(
      a.path + "/permissions",
      "PUT",
      { id: stateB.me.id, role: "editor" },
      { "X-Expected-Member": stateB.me.id },
    );
    expect(staleTab.status).toBe(409);
    expect(await staleTab.json()).toMatchObject({ code: "profileChanged" });

    // Grant edit permission to Nina.
    expect(
      (await a.request(a.path + "/permissions", "PUT", { id: stateB.me.id, role: "editor" }))
        .status,
    ).toBe(204);
    await evictDurableObject(exports.Household.getByName(a.slug));
    expect((await household(b)).me.role).toBe("editor");

    // Editors still cannot change permissions.
    const editorDenied = await b.request(b.path + "/permissions", "PUT", {
      id: stateC.me.id,
      role: "editor",
    });
    expect(editorDenied.status).toBe(403);
    expect(await editorDenied.json()).toMatchObject({ code: "ownerOnly" });

    // Nina can now edit Matt's entry, including idempotent retry, keeping Matt as author.
    const edited = { ...draft, note: "Edited by Nina", revision: 1 };
    expect((await b.write(edited, "PUT")).status).toBe(204);
    expect((await b.write(edited, "PUT")).status).toBe(204);
    expect((await household(a)).entries.find((e) => e.id === draft.id)).toMatchObject({
      author: stateA.me.id,
      name: "Matt",
      note: "Edited by Nina",
      revision: 2,
    });

    // Revoking edit permission immediately prevents further edits/deletes on others' entries.
    expect(
      (await a.request(a.path + "/permissions", "PUT", { id: stateB.me.id, role: "viewer" }))
        .status,
    ).toBe(204);
    const blockedPut = await b.write({ ...draft, note: "Blocked", revision: 2 }, "PUT");
    expect(blockedPut.status).toBe(403);
    expect(await blockedPut.json()).toMatchObject({ code: "authorOnly" });
    const blockedDel = await b.write({ id: draft.id, revision: 2 }, "DELETE");
    expect(blockedDel.status).toBe(403);
    expect(await blockedDel.json()).toMatchObject({ code: "authorOnly" });

    // Simulate legacy household without stored owner in KV; first member by rowid is backfilled.
    const stub = exports.Household.getByName(a.slug);
    await runInDurableObject(stub, (_, ctx) => {
      const current = ctx.storage.kv.get<Record<string, unknown>>("settings")!;
      const { owner: _removed, ...legacySettings } = current;
      ctx.storage.kv.put("settings", legacySettings);
    });
    await evictDurableObject(stub);
    expect((await household(a)).me.role).toBe("owner");
    expect((await household(b)).me.role).toBe("viewer");
  });

  it("lets only the household owner change the PIN with confirmation and invalidates pending unlocks", async () => {
    const a = await owner();
    const b = new Browser();
    await (await b.join(a.slug)).text();
    await b.profile("Nina");
    const pending = new Browser();
    const pendingJoin = await pending.join(a.slug);
    expect(pendingJoin.status).toBe(200);
    await pendingJoin.text();

    // Non-owner cannot change PIN.
    const denied = await b.request(b.path + "/pin", "PUT", { pin: "2468", confirm: "2468" });
    expect(denied.status).toBe(403);
    expect(await denied.json()).toMatchObject({ code: "ownerOnly" });

    // Validation checks confirmation and format.
    const mismatch = await a.request(a.path + "/pin", "PUT", { pin: "2468", confirm: "1357" });
    expect(mismatch.status).toBe(400);
    await mismatch.text();
    const shortPin = await a.request(a.path + "/pin", "PUT", { pin: "123", confirm: "123" });
    expect(shortPin.status).toBe(400);
    await shortPin.text();
    const stalePin = await a.request(
      a.path + "/pin",
      "PUT",
      { pin: "002468", confirm: "002468" },
      { "X-Expected-Member": (await b.log()).me.id },
    );
    expect(stalePin.status).toBe(409);
    expect(await stalePin.json()).toMatchObject({ code: "profileChanged" });

    // Owner changes PIN successfully.
    expect(
      (await a.request(a.path + "/pin", "PUT", { pin: "002468", confirm: "002468" })).status,
    ).toBe(204);
    await evictDurableObject(exports.Household.getByName(a.slug));

    // Pending unprofiled session from old PIN is invalidated; signed-in members stay active.
    const expiredPending = await pending.request(a.path + "/profile", "PUT", {
      name: "Late",
      avatar: portrait,
    });
    expect(expiredPending.status).toBe(401);
    await expiredPending.text();
    expect((await a.log()).me.name).toBe("Matt");
    expect((await b.log()).me.name).toBe("Nina");

    // Old PIN is rejected; new PIN unlocks.
    const oldTry = await new Browser().join(a.slug, pin);
    expect(oldTry.status).toBe(401);
    await oldTry.text();
    const newTry = await new Browser().join(a.slug, "002468");
    expect(newTry.status).toBe(200);
    await newTry.text();
  });
});
