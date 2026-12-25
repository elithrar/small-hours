# Small Hours

Mobile-first shared baby log built with React 19, Vite, [Crayons CSS](https://github.com/elithrar/crayons.css), and Cloudflare Workers + SQLite-backed Durable Objects (`cloudflare.config.ts`).

## Commands

Use Node 24 (`>=22.19`) and the `cf` CLI (never add a Wrangler config file).

```sh
npm ci                 # install deps (on npm 12+, add --allow-remote=all if remote tarballs are blocked)
npm run dev            # local dev via cf dev
npm run format         # Oxfmt
npm run check          # format:check, oxlint --deny-warnings, cf types + tsc, vitest, cf build, deploy dry-run
npm run test:browser   # production build + Playwright (includes axe-core WCAG 2.1 AA audits)
```

## Design Language & Crayons CSS

Small Hours is warm, hand-drawn, and built to be tapped half-asleep at 3am on small phones.

- **Use `crayons.css` primitives first**: `Button`, `IconButton`, `ToggleButton`, `Switch`, `Badge`, `Card` (with `tape`), `SegmentedControl`, `Field`, `Input`, `Textarea`, `Checkbox`, `DatePicker`, `Dialog`, `Heading`, `Text`, `Highlight`, `Separator`, `Icon`, `Sticker`, and `AvatarPortrait`. Reuse app wrappers (`Sheet`, `Portrait`, `Doodle`, `PinKeypad`, `ErrorMessage`) instead of reinventing controls.
- **Stay in the Crayons token & tint system**: use `--cr-paper`, `--cr-grain`, `--cr-sheet`, `--cr-ink`, `--cr-muted`, `--cr-fill`, `--cr-wax`, `--cr-hand`, `--cr-marker`, `--cr-danger`, `--cr-focus`, and palette colors (`yellow`, `blue`, `teal`, `purple`, `red`, `graphite`). Avoid flat generic cards, unstyled inputs, or ad-hoc color palettes.
- **Mobile & accessibility**: keep touch targets generous, avoid nested interactive elements (e.g. switches must be siblings of row buttons, not children), prevent horizontal overflow down to `320px` width, and pass `audit(page)` (WCAG 2.1 AA) in `test/flows.spec.ts`.
- **Localization**: `src/i18n/en.ts` defines all UI keys; keep `es.ts`, `fr.ts`, and `ru.ts` in sync (type-checked against `en.ts`). Add stable API error codes in `shared/problems.ts` and translate them in all four locales.

## Multiplayer, Permissions & Compatibility

Each household lives in one SQLite-backed `Household` Durable Object (`worker/household.ts`), fronted by `worker/index.ts` and shared Valibot schemas in `shared/model.ts`.

- **Live sync**: `/api/h/:slug/live` WebSockets are read-only invalidation channels that broadcast `"refresh"`; clients re-fetch the authenticated snapshot. Call `this.notify()` after any shared mutation (entries, profiles, permissions).
- **Roles & household settings**:
  - First member created is `owner` (backfilled from lowest `members.rowid` for legacy households); everyone else defaults to `viewer`.
  - Only `owner` can grant/revoke `editor` (`PUT /permissions`) or rotate the household PIN (`PUT /pin`, requires `pin === confirm`, deletes pending `member IS NULL` sessions, keeps active sessions signed in).
  - `owner` and `editor` can edit or delete any existing entry while preserving original `author` attribution (with idempotent retry tracking via `entry_edits`). Viewers can only edit their own entries and get compact view-only cards (`EntryCard`, member card in `HouseholdSheet`) when tapping others' rows.
- **Security & consistency**:
  - Enforce strict Valibot schemas, same-origin checks, and `X-Expected-Member` preconditions (`writer()`) on writes so stale tabs cannot act as another profile.
  - Re-check session state after any `await` (e.g., PBKDF2 hashing or WebAuthn verification) before mutating DO storage.
  - Keep `language` and `passkey` private to `me`; never expose them on `members[]` or `entries[]`.
- **Backward compatibility for live households & cached PWAs**:
  - Older Home Screen builds validate snapshots with `v.strictObject`. Gate new snapshot fields behind `include=` (none -> v1, `profile` -> v2, `household` -> current) and select explicit columns on `entries`.
  - Evolve DO SQLite schemas additively with `CREATE TABLE IF NOT EXISTS`, `CREATE INDEX IF NOT EXISTS`, or KV keys—never break existing DOs on upgrade.

## Deploying

Always use `cf` (`cloudflare.config.ts`). Default mode deploys to `*.workers.dev`; `--mode hosted` binds `smallhours.questionable.services` and disables `workers.dev` and previews.

### Deploy from scratch (new account or fork)

1. Run `npm ci` and `npm run check`.
2. Authenticate: `npx cf auth login` (use `--no-browser` over SSH/remote, or set `CLOUDFLARE_API_TOKEN` + `CLOUDFLARE_ACCOUNT_ID` in CI).
3. If a Worker named `small-hours` already exists in the account, rename `worker.name` in `cloudflare.config.ts`.
4. Deploy: `npm run deploy` (`cf deploy`). This auto-provisions the SQLite `Household` Durable Object and `PIN_LIMIT` rate-limit binding.

### Update an existing installation

- **Hosted production (`smallhours.questionable.services`)**: run `npm run check` (and browser tests for UI changes), then commit and push to `main`. Cloudflare Workers Builds runs `npx cf build --mode hosted` followed by `npx cf deploy --mode hosted --prebuilt --force`.
- **Manual CLI update**: run `npm run check`, then:
  ```sh
  npx cf build --mode hosted && npx cf deploy --mode hosted --prebuilt
  ```
  Omit `--mode hosted` for self-hosted `workers.dev` installs. Add `--force` only when intentionally overriding a prior API upload or active traffic split.
- **Verify rollout**: confirm the build succeeded, the new Worker version is at 100%, and `smallhours.questionable.services`, the `Household` SQLite DO export, `PIN_LIMIT`, `/api/*` worker-first routing, and `/h/* -> /` rewrite remain intact.
