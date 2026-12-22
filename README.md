# [Small Hours](https://smallhours.questionable.services/)

Small Hours was built to help you keep track of when the baby was last fed or changed, and to make it easy to mash a couple of buttons at 3am when you’re barely awake.

I built it to be super simple to use so that a grandparent, a nanny or an aunt can join your household without having to learn some weird bespoke software.

You can use the [hosted service](https://smallhours.questionable.services/), which is free of charge and comes with a warranty worth about that much. Or you’re welcome to [fork and self-host it](#run-your-own).

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/elithrar/small-hours)

<p>
  <img src="docs/screenshots/day.jpg" width="32%" alt="Today’s log with the most recent feed, change and note">
  <img src="docs/screenshots/entry.jpg" width="32%" alt="Logging a feed and a diaper change together at 3 a.m.">
  <img src="docs/screenshots/week.jpg" width="32%" alt="Seven days of totals with a link back to each day">
</p>

## Give it a try

1. [Create a household](https://smallhours.questionable.services/), confirm a 4–6 digit PIN and enter your name. Keep the face you get or tap **Customize** to draw your own.
2. Tap **Feed**, then **Done**. Changed a diaper too? Tap **Feed**, **Change**, **Done**. The clock starts at the time you tapped the first drawing. Everything else is optional.
3. Tap your face to copy the household link. Share the PIN separately. Anyone with both can join, pick a name and see the log.

Everyone starts in English. Pick English, Español, Français or Русский on **Who’s logging?** or tap your face and **Edit profile**. Your choice is yours. The household name, time zone and what anyone typed in a note stay the same.

Missed something overnight? Use the arrows to go back a day, or tap **Week** and pick a day. Tap the pencil to fix an entry you made. Everyone sees dates and times in the time zone of the person who created the household.

On an iPhone, join your household in Safari first. Tap **Share**, then [Add to Home Screen](https://support.apple.com/guide/iphone/open-as-web-app-iphea86e5236/ios). Tap **View More** if you don’t see it. Leave **Open as Web App** on and tap **Add**.

### Getting back in

Leave **Remember me on this device** checked when you sign out. Next time, open the household link, enter the PIN and tap **Continue as** with your name. Your portrait, language and the ability to edit your entries come back with you. Tap **Someone else** to make a separate profile.

Sharing an iPad? Anyone with that device and the PIN can use a remembered profile. To protect yours, tap your face and **Add a passkey** before signing out. You’ll need the PIN and that passkey to come back as you. On another device where the passkey is available, tap **Use a passkey** after entering the PIN. To turn that protection off, tap **Remove passkey** and confirm with your passkey.

**Forget me on this device** removes the shortcut. If you lose your cookies or forget your profile without setting up a passkey, you can still rejoin with the PIN and see old entries. Using the same name won’t give you back the pencil.

### A few things to know

- Pick a unique PIN. There’s no email or PIN reset. Use a nickname and keep sensitive details out of notes.
- You need a connection to read the log on launch and to save. If a save fails, leave the sheet open and tap **Done** when you’re back online. The app keeps your draft while it’s open.
- Each household has its own SQLite-backed [Durable Object](https://developers.cloudflare.com/durable-objects/). A WebSocket tells open tabs to refresh. The service worker caches the app’s public files and leaves the log out of its cache.

## Run your own

Use Node.js 24 and npm. You can develop locally without a Cloudflare account.

```sh
git clone https://github.com/elithrar/small-hours.git
cd small-hours
npm ci
npm run dev
```

Open the URL printed by `cf dev`. To try sharing, open your invite in a private window. For passkey testing use `localhost` on the printed port or your deployed HTTPS hostname. Passkeys are tied to the hostname.

To deploy with the [Cloudflare CLI](https://developers.cloudflare.com/workers/), use the button above or run the following from the same checkout.

```sh
npx cf auth login
npm run deploy
```

The default deploy uses your own `workers.dev` address and provisions the Durable Object and rate limiter. No external database or API keys are required. If you already have a Worker called `small-hours`, change the name in `cloudflare.config.ts` first. The `--mode hosted` option is reserved for the public installation at `smallhours.questionable.services`.

## Development

```sh
npm run check
npx playwright install chromium webkit firefox
npm run test:browser
```

The first command checks formatting and types, runs the Worker and date tests, builds the app and does a deployment dry run. The browser suite uses a local production preview.

The translation catalogs live in [src/i18n](src/i18n). English defines the keys and the other languages are type-checked against it. JavaScript’s `Intl` formats dates, times and plurals. The Worker keeps the preference on the member and sends stable error codes for the client to translate.

The UI uses [Crayons](https://github.com/elithrar/crayons.css). The drawings in `src/art` and the Home Screen icons are checked in. To redraw them, use `scripts/draw.py` with the Crayons art dependencies installed and its `scripts` directory on `PYTHONPATH`.
