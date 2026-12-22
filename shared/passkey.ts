import * as v from "valibot";
import { idSchema } from "./model";

export const challengeSchema = v.variant("action", [
  v.strictObject({ action: v.literal("register") }),
  v.strictObject({ action: v.literal("remove") }),
  v.strictObject({ action: v.literal("resume"), id: v.optional(idSchema) }),
]);
export type Challenge = v.InferOutput<typeof challengeSchema>;

// Keep the fields needed for verification. Browser-specific extensions and
// optional attestation metadata aren't part of the profile.
const encoded = v.pipe(v.string(), v.regex(/^[A-Za-z0-9_-]+$/));
const credential = {
  id: encoded,
  rawId: encoded,
  type: v.literal("public-key"),
  clientExtensionResults: v.object({}),
};
export const proofSchema = v.variant("action", [
  v.strictObject({
    action: v.literal("register"),
    credential: v.object({
      ...credential,
      response: v.object({ clientDataJSON: encoded, attestationObject: encoded }),
    }),
  }),
  v.strictObject({
    action: v.picklist(["remove", "resume"]),
    credential: v.object({
      ...credential,
      response: v.object({
        clientDataJSON: encoded,
        authenticatorData: encoded,
        signature: encoded,
        userHandle: v.optional(encoded),
      }),
    }),
  }),
]);
export type Proof = v.InferOutput<typeof proofSchema>;

// Validate the options the browser will pass to the authenticator.
export const registrationOptions = v.object({
  challenge: encoded,
  rp: v.object({ id: v.string(), name: v.string() }),
  user: v.object({ id: encoded, name: v.string(), displayName: v.string() }),
  pubKeyCredParams: v.array(v.object({ type: v.literal("public-key"), alg: v.number() })),
  authenticatorSelection: v.object({
    residentKey: v.literal("required"),
    requireResidentKey: v.literal(true),
    userVerification: v.literal("required"),
  }),
  timeout: v.number(),
  attestation: v.literal("none"),
});

export const authenticationOptions = v.object({
  challenge: encoded,
  rpId: v.string(),
  timeout: v.number(),
  userVerification: v.literal("required"),
  allowCredentials: v.optional(v.array(v.object({ type: v.literal("public-key"), id: encoded }))),
});
