const encoder = new TextEncoder();
const tokenPattern = /^[a-f0-9]{64}$/;
export const SESSION_DAYS = 400;
export const DAY_MS = 86_400_000;
export const PROFILE_MINUTES = 20;

export function newToken() {
  return crypto.getRandomValues(new Uint8Array(32)).toHex();
}

export async function tokenHash(token: string) {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(token))).toHex();
}

export async function pinHash(pin: string, salt: Uint8Array<ArrayBuffer>) {
  const secret = await crypto.subtle.importKey("raw", encoder.encode(pin), "PBKDF2", false, [
    "deriveBits",
  ]);
  return crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", iterations: 100_000, salt },
    secret,
    256,
  );
}

export function cookieName(url: URL, slug: string) {
  const local =
    url.protocol === "http:" && ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname);
  return (local ? "dev-" : "__Host-") + "sh-" + slug;
}

export function readToken(request: Request, url: URL, slug: string) {
  const prefix = cookieName(url, slug) + "=";
  const value = request.headers
    .get("Cookie")
    ?.split(";")
    .map((item) => item.trim())
    .find((item) => item.startsWith(prefix))
    ?.slice(prefix.length);
  return value && tokenPattern.test(value) ? value : null;
}

export function sessionCookie(url: URL, slug: string, token: string, seconds: number) {
  const name = cookieName(url, slug);
  const secure = name.startsWith("__Host-") ? "; Secure" : "";
  return name + "=" + token + "; Path=/; HttpOnly; SameSite=Lax" + secure + "; Max-Age=" + seconds;
}
