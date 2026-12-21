import * as v from "valibot";
import {
  authSchema,
  errorSchema,
  stateSchema,
  type Draft,
  type Edit,
  type Profile,
  type Removal,
} from "../shared/model";

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export function reason(error: unknown) {
  return error instanceof ApiError
    ? error.message
    : "Couldn’t reach Small Hours. Check your connection and try again.";
}

async function request(path: string, method = "GET", body?: unknown) {
  const response = await fetch("/api/" + path, {
    method,
    cache: "no-store",
    credentials: "same-origin",
    headers: body === undefined ? {} : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) {
    const result = v.safeParse(errorSchema, await response.json().catch(() => null));
    throw new ApiError(
      response.status,
      result.success
        ? result.output.error
        : "Small Hours couldn’t complete the request. Try again.",
    );
  }
  return response;
}

async function read<T>(response: Response, schema: v.GenericSchema<unknown, T>) {
  const result = v.safeParse(schema, await response.json().catch(() => null));
  if (!result.success)
    throw new ApiError(
      502,
      "Small Hours got an unexpected response. Reopen the app and try again.",
    );
  return result.output;
}

export async function authenticate(pin: string, slug?: string, confirm?: string) {
  const response = slug
    ? await request("h/" + slug + "/unlock", "POST", { pin })
    : await request("households", "POST", {
        pin,
        confirm,
        zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      });
  return (await read(response, authSchema)).slug;
}

export async function snapshot(slug: string, end?: string) {
  return read(await request("h/" + slug + (end ? "?end=" + end : "")), stateSchema);
}

export function profile(slug: string, person: Profile) {
  return request("h/" + slug + "/profile", "PUT", person);
}

export function save(slug: string, entry: Draft | Edit) {
  return request("h/" + slug + "/entries", "revision" in entry ? "PUT" : "POST", entry);
}

export function remove(slug: string, entry: Removal) {
  return request("h/" + slug + "/entries", "DELETE", entry);
}

export function logout(slug: string) {
  return request("h/" + slug + "/logout", "POST", {});
}
