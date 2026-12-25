import * as v from "valibot";
import {
  authSchema,
  errorSchema,
  stateSchema,
  type Draft,
  type Edit,
  type PermissionChange,
  type Profile,
  type Removal,
} from "../shared/model";

import { registrationOptions, authenticationOptions, type Challenge } from "../shared/passkey";
import type { ErrorKey } from "./i18n";

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: ErrorKey,
  ) {
    super(code);
  }
}

export function reason(error: unknown): ErrorKey {
  return error instanceof ApiError ? error.code : "network";
}

async function request(path: string, method = "GET", body?: unknown, expected?: string) {
  const headers = new Headers();
  if (body !== undefined) headers.set("Content-Type", "application/json");
  // Cookies are shared by tabs. A draft must stay with its original author.
  if (expected !== undefined) headers.set("X-Expected-Member", expected);
  const response = await fetch("/api/" + path, {
    method,
    cache: "no-store",
    credentials: "same-origin",
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) {
    const result = v.safeParse(errorSchema, await response.json().catch(() => null));
    throw new ApiError(response.status, result.success ? result.output.code : "requestFailed");
  }
  return response;
}

async function read<T>(response: Response, schema: v.GenericSchema<unknown, T>) {
  const result = v.safeParse(schema, await response.json().catch(() => null));
  if (!result.success) throw new ApiError(502, "badResponse");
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
  const path = "h/" + slug + "?include=household" + (end ? "&end=" + end : "");
  return read(await request(path), stateSchema);
}

export function profile(slug: string, person: Profile, member: string | undefined) {
  return request("h/" + slug + "/profile", "PUT", person, member ?? "new");
}

export function setPermission(slug: string, change: PermissionChange, member: string) {
  return request("h/" + slug + "/permissions", "PUT", change, member);
}

export function changePin(slug: string, pin: string, confirm: string, member: string) {
  return request("h/" + slug + "/pin", "PUT", { pin, confirm }, member);
}

export function save(slug: string, entry: Draft | Edit, member: string) {
  return request("h/" + slug + "/entries", "revision" in entry ? "PUT" : "POST", entry, member);
}

export function remove(slug: string, entry: Removal, member: string) {
  return request("h/" + slug + "/entries", "DELETE", entry, member);
}

export function logout(slug: string, remember: boolean, member: string) {
  return request("h/" + slug + "/logout" + (remember ? "?remember=1" : ""), "POST", {}, member);
}

export function rememberedProfile(slug: string, action: "resume" | "forget", id: string) {
  return request("h/" + slug + "/" + action, "POST", { id });
}

export async function passkey(slug: string, intent: Challenge, member?: string) {
  if (!window.isSecureContext || !window.PublicKeyCredential)
    throw new ApiError(0, "keyUnavailable");
  const path = "h/" + slug;
  const [browser, response] = await Promise.all([
    import("@simplewebauthn/browser"),
    request(path + "/challenge", "POST", intent, member),
  ]);
  const { action } = intent;
  let credential;
  try {
    credential =
      action === "register"
        ? await browser.startRegistration({
            optionsJSON: await read(response, registrationOptions),
          })
        : await browser.startAuthentication({
            optionsJSON: await read(response, authenticationOptions),
          });
  } catch (error) {
    if (error instanceof ApiError) throw error;
    const name = error instanceof Error ? error.name : "";
    if (name === "NotAllowedError" || name === "AbortError") throw new ApiError(0, "keyCancelled");
    throw new ApiError(0, "keyUnavailable");
  }
  return request(path + "/passkey", "POST", { action, credential });
}
