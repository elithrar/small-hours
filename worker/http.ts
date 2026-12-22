import * as v from "valibot";
import { problems, type Problem } from "../shared/problems";

export function json(data: unknown, status = 200, headers?: HeadersInit) {
  const h = new Headers(headers);
  h.set("Cache-Control", "private, no-store");
  h.set("X-Content-Type-Options", "nosniff");
  h.set("Referrer-Policy", "no-referrer");
  return Response.json(data, { status, headers: h });
}

export function problem(status: number, code: Problem, headers?: HeadersInit) {
  return json({ error: problems[code], code }, status, headers);
}

export const locked = () => problem(401, "locked");

const LIMIT = 8192;

export async function readBody<T>(
  request: Request,
  schema: v.GenericSchema<unknown, T>,
): Promise<T | Response> {
  if (
    request.headers.get("Content-Type")?.split(";")[0]?.trim().toLowerCase() !== "application/json"
  ) {
    return problem(415, "jsonOnly");
  }
  if (!request.body) return problem(400, "missingBody");
  const bytes = new Uint8Array(LIMIT);
  let size = 0;
  const reader = request.body.getReader();
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    if (value.length + size > LIMIT) {
      await reader.cancel();
      return problem(413, "tooLong");
    }
    bytes.set(value, size);
    size += value.length;
  }

  let body: unknown;
  try {
    body = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(0, size)));
  } catch {
    return problem(400, "invalidJSON");
  }
  const parsed = v.safeParse(schema, body);
  if (!parsed.success) return problem(400, "invalidDetails");
  return parsed.output;
}
