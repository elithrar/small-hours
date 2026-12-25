import { is } from "valibot";
import { isDay } from "../shared/date";
import {
  changePinSchema,
  createSchema,
  deleteSchema,
  draftSchema,
  editSchema,
  idSchema,
  memberIdSchema,
  permissionSchema,
  profileSchema,
  slugPattern,
  unlockSchema,
} from "../shared/model";
import {
  cookieName,
  DAY_MS,
  newToken,
  PROFILE_MINUTES,
  readToken,
  SESSION_DAYS,
  sessionCookie,
  tokenHash,
} from "./auth";
import { challengeSchema, proofSchema } from "../shared/passkey";
import { json, locked, problem, readBody } from "./http";
import { newName } from "./names";

export { Household } from "./household";

const sessionSeconds = (SESSION_DAYS * DAY_MS) / 1000;
const missing = () => problem(404, "notFound");

function remember(headers: Headers, url: URL, slug: string) {
  // On iOS the Home Screen app inherits cookies at install time, but not
  // localStorage. Only the last household name is readable by the client.
  const name = cookieName(url, "last");
  const secure = name.startsWith("__Host-") ? "; Secure" : "";
  headers.append(
    "Set-Cookie",
    name +
      "=" +
      slug +
      "; Path=/; SameSite=Lax" +
      secure +
      "; Max-Age=" +
      (slug ? sessionSeconds : 0),
  );
}

async function withinLimit(env: Env, request: Request, slug?: string) {
  const ip = request.headers.get("CF-Connecting-IP") || "local";
  const byAddress = await env.PIN_LIMIT.limit({ key: "sh:ip:" + ip });
  if (!byAddress.success || !slug) return byAddress.success;
  return (await env.PIN_LIMIT.limit({ key: "sh:home:" + slug })).success;
}

function slowDown() {
  return problem(429, "rateLimited", {
    "Retry-After": "10",
  });
}

function pending(url: URL, slug: string, token: string) {
  return json({ slug }, 200, {
    "Set-Cookie": sessionCookie(url, slug, token, PROFILE_MINUTES * 60),
  });
}

async function route(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  const url = new URL(request.url);
  const { pathname } = url;
  const method = request.method;
  const socket = request.headers.get("Upgrade")?.toLowerCase() === "websocket";
  const origin = request.headers.get("Origin");
  if ((origin && origin !== url.origin) || ((method !== "GET" || socket) && !origin)) {
    return problem(403, "directOnly");
  }

  const rooms = ctx.exports.Household;
  if (method === "POST" && pathname === "/api/households") {
    if (!(await withinLimit(env, request))) return slowDown();
    const body = await readBody(request, createSchema);
    if (body instanceof Response) return body;
    const token = newToken();
    const key = await tokenHash(token);
    for (let attempt = 0; attempt < 5; attempt++) {
      const slug = newName();
      if (await rooms.getByName(slug).create(body.pin, body.zone, key))
        return pending(url, slug, token);
    }
    return problem(503, "noName");
  }

  const match = /^\/api\/h\/([^/]+)(?:\/([a-z]+))?$/.exec(pathname);
  const slug = match?.[1];
  const action = match?.[2];
  if (!slug || !slugPattern.test(slug)) return missing();

  if (action === "unlock" && method === "POST") {
    if (!(await withinLimit(env, request, slug))) return slowDown();
    const body = await readBody(request, unlockSchema);
    if (body instanceof Response) return body;
    const token = newToken();
    const ok = await rooms.getByName(slug).unlock(body.pin, await tokenHash(token));
    return ok ? pending(url, slug, token) : problem(401, "badPIN");
  }

  const token = readToken(request, url, slug);
  if (!token) return locked();
  const key = await tokenHash(token);
  const home = rooms.getByName(slug);
  const last = cookieName(url, "last") + "=" + slug;
  const remembered = request.headers
    .get("Cookie")
    ?.split(";")
    .some((c) => c.trim() === last);

  if (action === "live" && method === "GET" && socket) {
    return home.fetch(new Request(url, { headers: { Upgrade: "websocket", "X-Session": key } }));
  }
  const expected = request.headers.get("X-Expected-Member") ?? undefined;
  if (expected !== undefined && expected !== "new" && !is(idSchema, expected))
    return problem(400, "invalidDetails");
  const deviceName = "device-" + slug;
  const deviceToken = readToken(request, url, deviceName);
  const device = () => (deviceToken ? tokenHash(deviceToken) : null);

  if (action === "logout" && method === "POST") {
    const keep = url.searchParams.get("remember") === "1";
    const proof = deviceToken ?? (keep ? newToken() : null);
    const saved = await home.logout(key, proof ? await tokenHash(proof) : null, keep, expected);
    if (saved instanceof Response) return saved;
    const headers = new Headers({ "Set-Cookie": sessionCookie(url, slug, "", 0) });
    if (saved && proof) {
      headers.append("Set-Cookie", sessionCookie(url, deviceName, proof, sessionSeconds));
      remember(headers, url, slug);
    } else if (remembered) remember(headers, url, "");
    return new Response(null, { status: 204, headers });
  }

  const signedIn = (response: Response) => {
    if (!response.ok) return response;
    const headers = new Headers({ "Set-Cookie": sessionCookie(url, slug, token, sessionSeconds) });
    remember(headers, url, slug);
    return new Response(null, { status: 204, headers });
  };

  if (action === "profile" && method === "PUT") {
    const body = await readBody(request, profileSchema);
    if (body instanceof Response) return body;
    return signedIn(await home.profile(key, body, expected));
  }
  if ((action === "resume" || action === "forget") && method === "POST") {
    const body = await readBody(request, memberIdSchema);
    if (body instanceof Response) return body;
    const response = await home.returnToProfile(key, await device(), body.id, action === "forget");
    return action === "resume" ? signedIn(response) : response;
  }
  if (action === "challenge" && method === "POST") {
    const body = await readBody(request, challengeSchema);
    if (body instanceof Response) return body;
    return home.challenge(key, await device(), body, url.origin, slug, expected);
  }
  if (action === "passkey" && method === "POST") {
    const body = await readBody(request, proofSchema);
    if (body instanceof Response) return body;
    const response = await home.verify(key, body, url.origin);
    return body.action === "resume" ? signedIn(response) : response;
  }
  if (action === "permissions" && method === "PUT") {
    const body = await readBody(request, permissionSchema);
    if (body instanceof Response) return body;
    return home.setPermission(key, body, expected);
  }
  if (action === "pin" && method === "PUT") {
    if (!(await withinLimit(env, request, slug))) return slowDown();
    const body = await readBody(request, changePinSchema);
    if (body instanceof Response) return body;
    return home.changePin(key, body.pin, expected);
  }
  if (!action && method === "GET") {
    const end = url.searchParams.get("end");
    if (end !== null && !isDay(end)) return problem(400, "invalidDay");
    const include = url.searchParams.get("include");
    const viewer =
      include === "profile" || include === "household"
        ? { device: await device(), household: include === "household" }
        : undefined;
    const response = await home.snapshot(key, end, viewer);
    const headers = new Headers(response.headers);
    const refresh = headers.has("X-Renew");
    headers.delete("X-Renew");
    if (refresh) headers.append("Set-Cookie", sessionCookie(url, slug, token, sessionSeconds));
    if (response.ok && (refresh || !remembered)) remember(headers, url, slug);
    return new Response(response.body, { status: response.status, headers });
  }
  if (action === "entries") {
    if (method === "POST") {
      const body = await readBody(request, draftSchema);
      return body instanceof Response ? body : await home.save(key, body, expected);
    }
    if (method === "PUT") {
      const body = await readBody(request, editSchema);
      return body instanceof Response ? body : await home.save(key, body, expected);
    }
    if (method === "DELETE") {
      const body = await readBody(request, deleteSchema);
      return body instanceof Response ? body : await home.remove(key, body, expected);
    }
  }
  return missing();
}

export default {
  async fetch(request, env, ctx): Promise<Response> {
    try {
      return await route(request, env, ctx);
    } catch (error) {
      console.error({
        message: "Household request failed",
        method: request.method,
        kind: error instanceof Error ? error.name : "unknown",
      });
      return problem(503, "unavailable");
    }
  },
} satisfies ExportedHandler<Env>;
