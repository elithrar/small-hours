import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from "@simplewebauthn/server";
import type { Challenge, Proof } from "../shared/passkey";
import { json, locked, problem } from "./http";

export const passkeyTables = `
  CREATE TABLE IF NOT EXISTS passkeys (
    member TEXT PRIMARY KEY REFERENCES members(id), id TEXT NOT NULL UNIQUE,
    publicKey BLOB NOT NULL, counter INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS challenges (
    session TEXT PRIMARY KEY REFERENCES sessions(key) ON DELETE CASCADE,
    action TEXT NOT NULL, member TEXT, challenge TEXT NOT NULL,
    origin TEXT NOT NULL, expires INTEGER NOT NULL
  );
`;

type Pending = {
  action: Challenge["action"];
  member: string | null;
  challenge: string;
  origin: string;
  expires: number;
};

type Credential = { member: string; id: string; publicKey: ArrayBuffer; counter: number };
const lifetime = 120_000;
const encoder = new TextEncoder();
const failed = () => problem(403, "passkeyFailed");

export function protectedProfile(sql: SqlStorage, member: string) {
  return sql.exec("SELECT 1 FROM passkeys WHERE member = ?", member).toArray().length > 0;
}

// The caller has already checked the session. Registration/removal are scoped
// to the signed-in member. A null member requests a discoverable credential.
export async function challenge(
  sql: SqlStorage,
  key: string,
  action: Challenge["action"],
  member: string | null,
  origin: string,
  slug: string,
) {
  const rpID = new URL(origin).hostname;
  const passkey =
    member &&
    sql.exec<{ id: string }>("SELECT id FROM passkeys WHERE member = ?", member).toArray()[0];
  let options;
  if (action === "register") {
    if (!member || passkey) return failed();
    const { name } = sql
      .exec<{ name: string }>("SELECT name FROM members WHERE id = ?", member)
      .one();
    options = await generateRegistrationOptions({
      rpName: "Small Hours",
      rpID,
      userName: name + " · " + slug,
      userDisplayName: name,
      userID: encoder.encode(member),
      authenticatorSelection: { residentKey: "required", userVerification: "required" },
      attestationType: "none",
      timeout: lifetime,
    });
  } else {
    if (member && !passkey) return failed();
    options = await generateAuthenticationOptions({
      rpID,
      userVerification: "required",
      timeout: lifetime,
      allowCredentials: passkey ? [{ id: passkey.id }] : undefined,
    });
  }
  // A sign-out while awaiting the library must invalidate this operation.
  const saved = sql.exec(
    `INSERT OR REPLACE INTO challenges (session, action, member, challenge, origin, expires)
     SELECT key, ?, ?, ?, ?, ? FROM sessions WHERE key = ? AND expires > ? AND member IS ?`,
    action,
    member,
    options.challenge,
    origin,
    Date.now() + lifetime,
    key,
    Date.now(),
    action === "resume" ? null : member,
  );
  return saved.rowsWritten ? json(options) : locked();
}

export async function verifyPasskey(
  sql: SqlStorage,
  key: string,
  proof: Proof,
  origin: string,
  active: (member: string | null) => boolean,
) {
  // Consume the challenge before verification. Even failed attempts are single use.
  const pending = sql
    .exec<Pending>(
      "DELETE FROM challenges WHERE session = ? RETURNING action, member, challenge, origin, expires",
      key,
    )
    .toArray()[0];
  if (!pending || pending.expires <= Date.now()) return problem(400, "challengeExpired");
  if (
    pending.action !== proof.action ||
    pending.origin !== origin ||
    proof.credential.id !== proof.credential.rawId
  )
    return failed();
  const expected = {
    expectedChallenge: pending.challenge,
    expectedOrigin: origin,
    expectedRPID: new URL(origin).hostname,
    requireUserVerification: true,
  };
  const member = pending.member;

  if (proof.action === "register") {
    if (!member || !active(member)) return locked();
    const result = await verifyRegistrationResponse({
      ...expected,
      response: proof.credential,
    }).catch(() => null);
    if (!result?.verified) return failed();
    const { credential } = result.registrationInfo;
    if (credential.id !== proof.credential.id) return failed();
    if (!active(member)) return locked();
    const saved = sql.exec(
      "INSERT OR IGNORE INTO passkeys (member, id, publicKey, counter) VALUES (?, ?, ?, ?)",
      member,
      credential.id,
      credential.publicKey,
      credential.counter,
    );
    return saved.rowsWritten ? { action: proof.action, member } : failed();
  }

  const credential = sql
    .exec<Credential>(
      "SELECT member, id, publicKey, counter FROM passkeys WHERE id = ?",
      proof.credential.id,
    )
    .toArray()[0];
  if (!credential || (member !== null && member !== credential.member)) return failed();
  const handle = proof.credential.response.userHandle;
  if (
    (!member || handle !== undefined) &&
    handle !==
      encoder.encode(credential.member).toBase64({ alphabet: "base64url", omitPadding: true })
  )
    return failed();
  const result = await verifyAuthenticationResponse({
    ...expected,
    response: proof.credential,
    credential: {
      id: credential.id,
      publicKey: new Uint8Array(credential.publicKey),
      counter: credential.counter,
    },
  }).catch(() => null);
  if (!result?.verified) return failed();
  if (!active(proof.action === "resume" ? null : credential.member)) return locked();
  // The credential may have been removed or used by another session during verification.
  const updated =
    proof.action === "remove"
      ? sql.exec(
          "DELETE FROM passkeys WHERE id = ? AND member = ? AND counter = ?",
          credential.id,
          credential.member,
          credential.counter,
        )
      : sql.exec(
          "UPDATE passkeys SET counter = ? WHERE id = ? AND member = ? AND counter = ?",
          result.authenticationInfo.newCounter,
          credential.id,
          credential.member,
          credential.counter,
        );
  return updated.rowsWritten ? { action: proof.action, member: credential.member } : failed();
}
