import * as v from "valibot";
import { isDay, validZone } from "./date";
import { avatarSchema } from "./avatar";
import { problems, type Problem } from "./problems";

export const NOTE_LIMIT = 1000;
export const NAME_LIMIT = 32;

export const slugPattern = /^[a-z]{2,12}-[a-z]{2,12}-[a-z]{2,12}$/;
export const slugSchema = v.pipe(v.string(), v.regex(slugPattern));
export const pinSchema = v.pipe(v.string(), v.regex(/^[0-9]{4,6}$/));
export const zoneSchema = v.pipe(v.string(), v.maxLength(64), v.check(validZone));
export const daySchema = v.pipe(v.string(), v.check(isDay));
export const idSchema = v.pipe(v.string(), v.uuid());
export const revisionSchema = v.pipe(v.number(), v.safeInteger(), v.minValue(1));
export const languageSchema = v.picklist(["en", "es", "fr", "ru"]);
export type Language = v.InferOutput<typeof languageSchema>;
export const defaultLanguage: Language = "en";
export const roleSchema = v.picklist(["owner", "editor", "viewer"]);
export type Role = v.InferOutput<typeof roleSchema>;

const identity = {
  name: v.pipe(
    v.string(),
    v.trim(),
    v.minLength(1),
    v.maxLength(NAME_LIMIT),
    v.regex(/^[^\p{Cc}\u202a-\u202e\u2066-\u2069]+$/u),
  ),
  avatar: avatarSchema,
};
export const profileSchema = v.strictObject({ ...identity, language: v.optional(languageSchema) });
export const createSchema = v.pipe(
  v.strictObject({ pin: pinSchema, confirm: pinSchema, zone: zoneSchema }),
  v.check(({ pin, confirm }) => pin === confirm),
);
export const changePinSchema = v.pipe(
  v.strictObject({ pin: pinSchema, confirm: pinSchema }),
  v.check(({ pin, confirm }) => pin === confirm),
);
export const unlockSchema = v.strictObject({ pin: pinSchema });
export const authSchema = v.strictObject({ slug: slugSchema });

const timestamp = v.pipe(
  v.number(),
  v.safeInteger(),
  v.minValue(Date.UTC(2000, 0, 1)),
  v.maxValue(Date.UTC(2100, 0, 1) - 1),
);
const eventFields = {
  id: idSchema,
  at: timestamp,
  feed: v.nullable(v.picklist(["feed", "breast", "formula", "both"])),
  change: v.nullable(v.picklist(["change", "wet", "poop", "both"])),
  note: v.pipe(v.string(), v.trim(), v.maxLength(NOTE_LIMIT)),
};
const draft = v.strictObject(eventFields);
const hasContent = (entry: Draft) => Boolean(entry.feed || entry.change || entry.note);
export const draftSchema = v.pipe(draft, v.check(hasContent));
export const editSchema = v.pipe(
  v.strictObject({ ...eventFields, revision: revisionSchema }),
  v.check((entry) => hasContent(entry)),
);
export const deleteSchema = v.strictObject({ id: idSchema, revision: revisionSchema });

export const memberIdSchema = v.strictObject({ id: idSchema });
export const permissionSchema = v.strictObject({
  id: idSchema,
  role: v.picklist(["editor", "viewer"]),
});
const memberSchema = v.strictObject({
  ...profileSchema.entries,
  id: idSchema,
  passkey: v.optional(v.boolean()),
  role: v.optional(roleSchema),
});
const householdMemberSchema = v.strictObject({
  id: idSchema,
  ...identity,
  role: roleSchema,
  entries: v.pipe(v.number(), v.safeInteger(), v.minValue(0)),
  lastAt: v.nullable(timestamp),
});
const entrySchema = v.strictObject({
  ...eventFields,
  revision: revisionSchema,
  day: daySchema,
  author: idSchema,
  ...identity,
});

export const stateSchema = v.variant("state", [
  v.strictObject({
    state: v.literal("profile"),
    remembered: v.optional(v.array(memberSchema)),
    hasPasskeys: v.optional(v.boolean()),
  }),
  v.strictObject({
    state: v.literal("ready"),
    me: memberSchema,
    zone: zoneSchema,
    today: daySchema,
    end: daySchema,
    entries: v.array(entrySchema),
    lastFeed: v.nullable(timestamp),
    lastChange: v.nullable(timestamp),
    members: v.optional(v.array(householdMemberSchema)),
  }),
]);
export const errorSchema = v.object({
  error: v.string(),
  code: v.custom<Problem>((value) => typeof value === "string" && Object.hasOwn(problems, value)),
});

export type Profile = v.InferOutput<typeof profileSchema>;
export type Draft = v.InferOutput<typeof draft>;
export type Entry = v.InferOutput<typeof entrySchema>;
export type HouseholdMember = v.InferOutput<typeof householdMemberSchema>;
export type HouseholdState = v.InferOutput<typeof stateSchema>;
export type Setup = Extract<HouseholdState, { state: "profile" }>;
export type Logbook = Extract<HouseholdState, { state: "ready" }>;
export type Edit = v.InferOutput<typeof editSchema>;
export type Removal = v.InferOutput<typeof deleteSchema>;
export type PermissionChange = v.InferOutput<typeof permissionSchema>;
