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
});
