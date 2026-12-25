import { setTimeout as delay } from "node:timers/promises";
import { test, expect, type Page, type BrowserContext } from "@playwright/test";
import { portrait } from "./portrait";
import { AxeBuilder } from "@axe-core/playwright";
import { parse } from "valibot";
import { authSchema, stateSchema } from "../shared/model";

const pin = "0135";
const zone = "America/New_York";

const button = (page: Page, name: string | RegExp) =>
  page.getByRole("button", { name, exact: typeof name === "string" });

async function keypad(page: Page, value = pin) {
  for (const digit of value) await button(page, digit).click();
}

// These browsers all share a local IP. Respect the same cooldown as setup.
async function unlock(page: Page, value = pin, label = "Unlock") {
  const submit = async () => {
    await keypad(page, value);
    const response = page.waitForResponse("**/unlock");
    await button(page, label).click();
    return response;
  };
  const response = await submit();
  if (response.status() === 429) {
    const seconds = Number(response.headers()["retry-after"]);
    expect(seconds).toBe(10);
    await delay(seconds * 1000);
    expect((await submit()).status()).not.toBe(429);
  }
}

async function name(page: Page, value: string) {
  await page.getByLabel("Your name").fill(value);
  await button(page, "Done").click();
  await expect(button(page, "Feed")).toBeVisible();
}

async function create(context: BrowserContext, base: string) {
  const headers = { Origin: base };
  const provision = () =>
    context.request.post(base + "/api/households", {
      headers,
      data: { pin, confirm: pin, zone },
    });
  // All local browsers share one IP. A fast run can create ten households
  // in the same limit window. Honor the server's cooldown once during setup.
  let response = await provision();
  if (response.status() === 429) {
    const seconds = Number(response.headers()["retry-after"]);
    expect(seconds).toBe(10);
    await delay(seconds * 1000);
    response = await provision();
  }
  expect(response.status()).toBe(200);
  const { slug } = parse(authSchema, await response.json());
  const profile = await context.request.put(base + "/api/h/" + slug + "/profile", {
    headers,
    data: { name: "Matt", avatar: portrait },
  });
  expect(profile.status()).toBe(204);
  return slug;
}

async function audit(page: Page) {
  const result = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  expect(
    result.violations.map((issue) => [issue.id, issue.nodes.map((node) => node.target)]),
  ).toEqual([]);
}

test("invite links load the app, missing scripts never receive the app shell", async ({ page }) => {
  const path = "/h/sleepy-peach-bunny";
  const response = await page.goto(path);
  expect(response?.status()).toBe(200);
  await expect(page.getByRole("heading", { name: "Enter your PIN" })).toBeVisible();
  expect(new URL(page.url()).pathname).toBe(path);
  const script = await page.request.get("/assets/missing-check.js");
  expect(script.status()).toBe(404);
  expect(script.headers()["cache-control"] ?? "").not.toMatch(/immutable|31536000/);
});

test("a new household, invite, live combined log and author-only edits", async ({
  page,
  browser,
  baseURL,
}) => {
  await page.goto("/");
  await button(page, "Create a household").click();
  await keypad(page, "013");
  await expect(button(page, "Continue")).toBeDisabled();
  await button(page, "5").click();
  await button(page, "Continue").click();
  await keypad(page, "9999");
  await button(page, "Create household").click();
  await expect(page.getByRole("alert")).toContainText("don’t match");
  await keypad(page);
  await button(page, "Create household").click();
  await button(page, "Shuffle").click();
  await name(page, "Matt");
  const url = page.url();
  expect(url).toMatch(/\/h\/[a-z]+-[a-z]+-[a-z]+$/);
  await button(page, "Invite someone").click();
  await expect(page.getByRole("dialog")).toContainText(url.split("/").at(-1)!);
  await button(page, "Close").click();

  const other = await browser.newContext({
    baseURL,
    viewport: { width: 375, height: 740 },
    timezoneId: "Asia/Tokyo",
  });
  try {
    const second = await other.newPage();
    await second.goto("/");
    await button(second, "Join a household").click();
    await second.getByLabel("Household name or link").fill(url);
    await button(second, "Continue").click();
    await expect(button(second, "Feed")).toHaveCount(0);
    await unlock(second, "0000");
    await expect(second.getByRole("alert")).toContainText("PIN");
    await unlock(second);
    await name(second, "Nina");

    await button(page, "Feed").click();
    await button(page, "Change").click();
    await button(page, "Done").click();
    const row = second.getByRole("listitem");
    await expect(row).toContainText("Feed + change");
    await expect(row).toContainText("Matt");
    await expect(button(second, /Edit Feed/)).toHaveCount(0);
    await expect(second.locator(".tally")).toHaveText("1 feed1 change0 notes");
    await button(page, /Edit Feed/).click();
    await button(page, "Breast").click();
    await button(page, "Wet").click();
    await page.getByRole("textbox").fill("Back asleep");
    await button(page, "Done").click();
    await expect(row).toContainText("Breast · Wet");
    await expect(row).toContainText("Back asleep");
    await button(second, "Note").click();
    await second.getByRole("textbox").fill("All tucked in");
    await button(second, "Done").click();
    await expect(page.getByRole("listitem").filter({ hasText: "All tucked in" })).toContainText(
      "Nina",
    );
    await button(page, /Edit Feed/).click();
    await button(page, "Delete entry").click();
    await button(page, "Delete").click();
    await expect(row).toHaveCount(1);
    await expect(row).toContainText("All tucked in");

    await second.goto("/");
    await expect(second).toHaveURL(url);
    await expect(button(second, /Household and profile, Nina/)).toBeVisible();
    await button(second, /Household and profile/).click();
    await button(second, "Edit profile").click();
    await second.getByLabel("Your name").fill("Dee");
    await button(second, "Save").click();
    await expect(page.getByRole("listitem")).toContainText("Dee");
    await button(second, /Household and profile/).click();
    await button(second, "Sign out").click();
    await button(second, "Sign out").click();
    await expect(button(second, "Unlock")).toBeVisible();
    await second.goto(url);
    await expect(button(second, "Unlock")).toBeVisible();
    await expect(second.getByText("All tucked in")).toHaveCount(0);
  } finally {
    await other.close();
  }
});

test("a member can resume after the PIN or forget just their profile", async ({
  page,
  context,
  baseURL,
}) => {
  const slug = await create(context, baseURL!);
  await page.goto("/h/" + slug);
  const signOut = async (person: string) => {
    await button(page, "Household and profile, " + person).click();
    await button(page, "Sign out").click();
    await expect(page.getByRole("checkbox", { name: "Remember me on this device" })).toBeChecked();
    await button(page, "Sign out").click();
    await expect(button(page, "Unlock")).toBeVisible();
  };
  await button(page, "Note").click();
  await page.getByRole("textbox").fill("Back to sleep");
  await button(page, "Done").click();
  await signOut("Matt");
  await page.goto("/");
  await expect(button(page, "Unlock")).toBeVisible();
  await expect(page.getByText(/Matt|Back to sleep/)).toHaveCount(0);
  await unlock(page);
  await expect(button(page, "Continue as Matt")).toBeVisible();
  await expect(page.getByText("Back to sleep")).toHaveCount(0);
  await audit(page);
  await button(page, "Someone else").click();
  await name(page, "Dee");
  await expect(button(page, /Edit Note/)).toHaveCount(0);
  await signOut("Dee");
  await unlock(page);
  await button(page, "Forget Dee on this device").click();
  await button(page, "Forget profile").click();
  await expect(button(page, "Continue as Dee")).toHaveCount(0);
  await button(page, "Continue as Matt").click();
  await button(page, /Edit Note/).click();
  await expect(page.getByRole("textbox")).toHaveValue("Back to sleep");
  await page.getByRole("textbox").fill("Asleep");
  await button(page, "Done").click();
  await expect(page.getByRole("listitem")).toContainText("Asleep");
  await signOut("Matt");
  await unlock(page);
  await button(page, "Forget me on this device").click();
  await button(page, "Forget profile").click();
  await expect(page.getByLabel("Your name")).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Your name")).toBeVisible();
  await expect(button(page, "Continue as Matt")).toHaveCount(0);
});

test("a stale onboarding tab cannot overwrite a profile resumed in another tab", async ({
  page,
  context,
  baseURL,
}) => {
  const slug = await create(context, baseURL!);
  const path = "/h/" + slug;
  await page.goto(path);
  await button(page, "Household and profile, Matt").click();
  await button(page, "Sign out").click();
  await button(page, "Sign out").click();
  await unlock(page);
  await button(page, "Someone else").click();
  await page.getByLabel("Your name").fill("Dee");

  const second = await context.newPage();
  await second.goto(path);
  await button(second, "Continue as Matt").click();
  await expect(button(second, "Household and profile, Matt")).toBeVisible();

  await page.bringToFront();
  const submitted = page.waitForResponse("**/profile");
  await button(page, "Done").click();
  expect((await submitted).status()).toBe(409);
  await expect(page.getByRole("alert")).toContainText("profile changed");
  await second.reload();
  await expect(button(second, "Household and profile, Matt")).toBeVisible();
});

test("languages belong to members, including preview, cancel, the calendar and a shared entry", async ({
  page,
  context,
  browser,
  baseURL,
}) => {
  const slug = await create(context, baseURL!);
  await page.goto("/h/" + slug);
  const second = await browser.newContext({
    baseURL,
    viewport: { width: 320, height: 568 },
    locale: "fr-FR",
    timezoneId: "America/New_York",
  });
  try {
    const guest = await second.newPage();
    const pick = (name: string) => guest.getByRole("radio", { name, exact: true }).click();
    await guest.goto("/h/" + slug);
    await unlock(guest);
    await expect(guest.getByRole("radio", { name: "English" })).toBeChecked();
    await guest.getByLabel("Your name").fill("Léa");
    await pick("Español");
    await expect(guest.getByRole("heading", { name: "¿Quién anota?" })).toBeVisible();
    await expect(guest.getByLabel("Tu nombre")).toHaveValue("Léa");
    await audit(guest);
    await button(guest, "Listo").click();
    await button(guest, "Toma").click();
    await button(guest, "Fórmula").click();
    await button(guest, "Cambio").click();
    await button(guest, "Pipí").click();
    await expect(guest.getByRole("spinbutton")).toHaveCount(2);
    await expect(guest.getByRole("spinbutton", { name: "Hora", exact: true })).toHaveAttribute(
      "aria-valuemax",
      "23",
    );
    await guest.locator(".cr-date-trigger").click();
    await expect(button(guest, "Mes anterior")).toBeVisible();
    await guest.keyboard.press("Escape");
    await guest.getByRole("textbox").fill("Se durmió");
    await button(guest, "Listo").click();
    await expect(guest.getByRole("listitem")).toContainText("Fórmula · Pipí");
    await expect(page.getByRole("listitem")).toContainText("Formula · Wet");
    await expect(page.getByRole("listitem")).toContainText("Se durmió");
    await guest.reload();
    await expect(guest.locator("html")).toHaveAttribute("lang", "es");
    const edit = async () => {
      await button(guest, "Hogar y perfil, Léa").click();
      await button(guest, "Editar perfil").click();
    };
    await edit();
    await pick("Français");
    await expect(guest.getByRole("dialog", { name: "Votre profil" })).toBeVisible();
    await guest.getByLabel("Votre prénom").fill("\u202e");
    await button(guest, "Enregistrer").click();
    await expect(guest.getByRole("alert")).toHaveText("Vérifiez les informations et réessayez.");
    await button(guest, "Fermer").click();
    await expect(guest.locator("html")).toHaveAttribute("lang", "es");
    await edit();
    await pick("Русский");
    await button(guest, "Сохранить").click();
    await expect(button(guest, "Кормление")).toBeVisible();
    await guest.reload();
    await expect(guest.locator("html")).toHaveAttribute("lang", "ru");
    await expect(guest.getByRole("listitem")).toContainText("Смесь · Моча");
    const labels = guest.locator(".quick button > span");
    await expect(labels).toHaveCount(3);
    expect(
      await labels.evaluateAll((elements) =>
        elements.every((el) => {
          const range = document.createRange();
          range.selectNodeContents(el);
          return range.getClientRects().length === 1;
        }),
      ),
    ).toBe(true);
    await pick("Неделя");
    await expect(button(guest, "Сегодня, 1 кормление, 1 смена, 1 заметка")).toBeVisible();
    await expect(guest.locator(".week-row")).toHaveCount(7);
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(button(page, "Feed")).toBeVisible();
  } finally {
    await second.close();
  }
});

test("cancelling or lacking passkey support leaves the existing profile usable", async ({
  page,
  context,
  baseURL,
}) => {
  const origin = baseURL!.replace("127.0.0.1", "localhost");
  const slug = await create(context, origin);
  await page.goto(origin + "/h/" + slug);
  // Exercise both platform outcomes without prompting for a real credential.
  await page.evaluate(() => {
    if (!window.PublicKeyCredential)
      Object.defineProperty(window, "PublicKeyCredential", { value: class {}, configurable: true });
    Object.defineProperty(navigator, "credentials", {
      value: {
        create: async () => {
          throw new DOMException("Cancelled", "NotAllowedError");
        },
      },
    });
  });
  await button(page, "Household and profile, Matt").click();
  await button(page, "Add a passkey").click();
  await button(page, "Add a passkey").click();
  await expect(page.getByRole("alert")).toContainText("cancelled");
  await page.evaluate(() =>
    Object.defineProperty(window, "PublicKeyCredential", { value: undefined }),
  );
  await button(page, "Add a passkey").click();
  await expect(page.getByRole("alert")).toContainText("aren’t available");
  await button(page, "Cancel").click();
  await page.reload();
  await button(page, "Household and profile, Matt").click();
  await expect(button(page, "Add a passkey")).toBeVisible();
});

test("a passkey protects a remembered profile and restores it on a fresh device", async ({
  page,
  context,
  browserName,
  baseURL,
}) => {
  test.skip(
    browserName !== "chromium",
    "The virtual WebAuthn authenticator uses Chromium's DevTools protocol.",
  );
  // A DNS name is required as the WebAuthn relying party ID.
  const origin = baseURL!.replace("127.0.0.1", "localhost");
  const cdp = await context.newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2",
      transport: "internal",
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });
  const slug = await create(context, origin);
  const url = origin + "/h/" + slug;
  const api = origin + "/api/h/" + slug;
  const identity = async () => {
    const response = await context.request.get(api + "?include=profile");
    const state = parse(stateSchema, await response.json());
    if (state.state !== "ready") throw new Error("Expected a signed-in member");
    return state.me;
  };
  const account = button(page, "Household and profile, Matt");
  const signOut = async () => {
    await account.click();
    await button(page, "Sign out").click();
    await button(page, "Sign out").click();
    await expect(button(page, "Unlock")).toBeVisible();
  };
  await page.goto(url);
  const before = await identity();
  await account.click();
  await button(page, "Add a passkey").click();
  await button(page, "Add a passkey").click();
  await expect(button(page, "Remove passkey")).toBeVisible();
  await button(page, "Close").click();
  await signOut();
  await unlock(page);
  await expect(button(page, "Continue as Matt")).toBeVisible();
  const withoutKey = await context.request.post(api + "/resume", {
    headers: { Origin: origin },
    data: { id: before.id },
  });
  expect(withoutKey.status()).toBe(403);
  expect(await withoutKey.json()).toMatchObject({ code: "passkeyRequired" });
  await button(page, "Continue as Matt").click();
  await expect(account).toBeVisible();
  expect(await identity()).toMatchObject({ id: before.id, passkey: true });
  await signOut();
  await context.clearCookies();
  await page.goto(url);
  await unlock(page);
  await expect(button(page, "Use a passkey")).toBeVisible();
  await expect(button(page, "Continue as Matt")).toHaveCount(0);
  await button(page, "Use a passkey").click();
  await expect(account).toBeVisible();
  expect(await identity()).toMatchObject({ id: before.id, passkey: true });
  await account.click();
  await button(page, "Remove passkey").click();
  await button(page, "Remove passkey").click();
  await expect(button(page, "Add a passkey")).toBeVisible();
  expect(await identity()).toMatchObject({ id: before.id, passkey: false });
});

test("interrupted setup keeps the name, portrait and language while rechecking the PIN", async ({
  page,
  context,
  baseURL,
}) => {
  const slug = await create(context, baseURL!);
  await context.clearCookies();
  await page.goto("/h/" + slug);
  await unlock(page);
  await page.getByLabel("Your name").fill("Nina");
  await button(page, "Shuffle").click();
  await page.getByRole("radio", { name: "Français" }).click();
  const face = button(page, "Modifier le portrait");
  const design = await face.innerHTML();
  await context.clearCookies();
  await button(page, "Terminé").click();
  await expect(button(page, "Déverrouiller")).toBeVisible();
  await unlock(page, pin, "Déverrouiller");
  await expect(page.getByLabel("Votre prénom")).toHaveValue("Nina");
  expect(await face.innerHTML()).toEqual(design);
  await button(page, "Terminé").click();
  await expect(button(page, "Foyer et profil, Nina")).toBeVisible();
  await page.reload();
  await button(page, "Foyer et profil, Nina").click();
  await button(page, "Déconnexion").click();
  await button(page, "Déconnexion").click();
  await unlock(page);
  await button(page, "Continuer en tant que Nina").click();
  await expect(button(page, "Repas")).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "fr");
});

test("customizing a Crayons portrait is optional, reversible and persistent", async ({
  page,
  context,
  baseURL,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  const slug = await create(context, baseURL!);
  await page.goto("/");
  const open = () => button(page, /Household and profile, Matt/).click();
  await open();
  await button(page, "Edit profile").click();
  await button(page, "Customize").click();
  const picker = page.getByRole("dialog", { name: "Your portrait", exact: true });
  const chooseHair = async () => {
    await picker.getByRole("tab", { name: "Hair" }).click();
    await picker.getByRole("radio", { name: "Curly bob", exact: true }).click();
    await picker.getByRole("radio", { name: "Soft black", exact: true }).click();
  };
  await chooseHair();
  await picker.getByRole("button", { name: "Close", exact: true }).click();
  await button(page, "Customize").click();
  await picker.getByRole("tab", { name: "Hair" }).click();
  await expect(picker.getByRole("radio", { name: "Quiff" })).toBeChecked();
  await chooseHair();
  await picker.getByRole("radio", { name: "Pointed beard" }).click();
  await expect(picker.getByRole("img", { name: "Avatar preview" })).toBeInViewport({ ratio: 0.95 });
  await picker.getByRole("tab", { name: "Features" }).click();
  await expect(picker.getByRole("radio", { name: "Natural", exact: true })).toBeChecked();
  await picker.getByRole("radio", { name: "One raised" }).click();
  await picker.getByRole("tab", { name: "Extras" }).click();
  await picker.getByRole("radio", { name: "Slim shades" }).click();
  await picker.getByRole("radio", { name: "Linen blouse" }).click();
  await expect(picker.getByRole("img", { name: "Avatar preview" })).toBeVisible();
  await audit(page);
  await button(page, "Use portrait").click();
  await button(page, "Save").click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.reload();
  await open();
  await button(page, "Edit profile").click();
  await button(page, "Customize").click();
  await picker.getByRole("tab", { name: "Hair" }).click();
  await expect(picker.getByRole("radio", { name: "Curly bob" })).toBeChecked();
  await expect(picker.getByRole("radio", { name: "Soft black" })).toBeChecked();
  await picker.getByRole("tab", { name: "Features" }).click();
  await expect(picker.getByRole("radio", { name: "One raised" })).toBeChecked();
  await picker.getByRole("tab", { name: "Extras" }).click();
  await expect(picker.getByRole("radio", { name: "Slim shades" })).toBeChecked();
  await expect(picker.getByRole("radio", { name: "Linen blouse" })).toBeChecked();
  const res = await context.request.get(baseURL + "/api/h/" + slug);
  const state = parse(stateSchema, await res.json());
  expect(state).toMatchObject({
    state: "ready",
    me: {
      avatar: {
        ...portrait,
        hair: "curlyBob",
        beard: "pointed",
        hairColor: "softBlack",
        brows: "raised",
        shirt: "linen",
        glasses: "slimShades",
      },
    },
  });
});

test("activity details stay under their own button when the other activity changes", async ({
  page,
  context,
  baseURL,
}) => {
  await create(context, baseURL!);
  await page.emulateMedia({ reducedMotion: "reduce" });
  const bounds = (name: string | RegExp) =>
    button(page, name).evaluate((el) => {
      const { left, right, top, bottom } = el.getBoundingClientRect();
      return { left, right, top, bottom };
    });

  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 568 });
    await page.goto("/");
    await button(page, "Feed").click();
    await button(page, "Breast").waitFor();
    await page.evaluate(() => document.fonts.ready);
    await expect(button(page, "Wet")).toHaveCount(0);
    const breast = await bounds("Breast");
    const formula = await bounds("Formula");
    await button(page, "Change").click();
    expect(await bounds("Breast")).toEqual(breast);
    expect(await bounds("Formula")).toEqual(formula);
    const wet = await bounds("Wet");
    const poop = await bounds("Poop");
    const date = await bounds(/^Date /);
    for (const [name, first, last] of [
      ["Feed", breast, formula],
      ["Change", wet, poop],
    ] as const) {
      const activity = await bounds(name);
      expect(first.left).toBeCloseTo(activity.left, 0);
      expect(last.right).toBeCloseTo(activity.right, 0);
      expect(first.top).toBeGreaterThan(activity.bottom);
      expect(last.top).toBe(first.top);
      expect(last.bottom).toBeLessThan(date.top);
    }
    await button(page, "Feed").click();
    await expect(button(page, "Breast")).toHaveCount(0);
    expect(await bounds("Wet")).toEqual(wet);
    expect(await bounds("Poop")).toEqual(poop);
  }
});

test("a past entry, time wheels and weekly drill-down", async ({ page, context, baseURL }) => {
  await create(context, baseURL!);
  await page.goto("/");
  await button(page, "Previous day").click();
  await expect(page.getByRole("heading", { name: "Yesterday" })).toBeVisible();
  await button(page, "Change").click();
  await button(page, "Poop").click();
  const wheel = (label: string) => page.getByRole("spinbutton", { name: label, exact: true });
  await wheel("Hour").press("Home");
  await wheel("Hour").press("ArrowDown");
  await wheel("Hour").press("ArrowDown");
  await wheel("Minute").press("Home");
  await wheel("AM or PM").press("Home");
  await expect(wheel("Hour")).toHaveAttribute("aria-valuetext", "3");
  await button(page, "Done").click();
  await expect(page.getByRole("listitem")).toContainText("3:00 am");
  await button(page, "Next day").click();
  await expect(page.getByText("Nothing logged yet")).toBeVisible();
  await expect(page.locator(".relative")).toContainText("ago");
  await page.getByRole("radio", { name: "Week" }).click();
  await expect(page.locator(".week-row")).toHaveCount(7);
  await expect(page.locator(".tally")).toHaveText("0 feeds1 change0 notes");
  await button(page, "Previous week").click();
  await expect(page.locator(".tally")).toHaveText("0 feeds0 changes0 notes");
  await button(page, "Next week").click();
  await expect(page.locator(".tally")).toHaveText("0 feeds1 change0 notes");
  await page.locator(".week-row").nth(1).click();
  await expect(page.getByRole("listitem")).toContainText("Poop");
  await button(page, "Back to today").click();
  await expect(page.getByRole("heading", { name: "Today" })).toBeVisible();
});

test("the calendar can backdate an entry and reset to its original day", async ({
  page,
  context,
  baseURL,
}) => {
  await create(context, baseURL!);
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("/");
  await button(page, "Feed").click();
  const trigger = button(page, /^Date /);
  const original = await trigger.innerText();
  const yesterday = async () => {
    await trigger.click();
    await expect(button(page, "Reset date")).toBeInViewport();
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("Enter");
    await expect(trigger).not.toHaveText(original);
  };
  await yesterday();
  await trigger.click();
  await audit(page);
  await button(page, "Reset date").click();
  await expect(trigger).toHaveText(original);
  await yesterday();
  await button(page, "Done").click();
  await expect(page.getByRole("heading", { name: "Yesterday" })).toBeVisible();
  await expect(page.getByRole("listitem")).toHaveCount(1);
  await button(page, "Next day").click();
  await expect(page.getByText("Nothing logged yet")).toBeVisible();
});

test("dismissing the keyboard restores the page behind the sheet", async ({
  page,
  context,
  baseURL,
}) => {
  const slug = await create(context, baseURL!);
  for (let i = 0; i < 7; i++) {
    const res = await context.request.post(baseURL + "/api/h/" + slug + "/entries", {
      headers: { Origin: baseURL! },
      data: {
        id: crypto.randomUUID(),
        at: Date.now(),
        feed: "feed",
        change: null,
        note: "Example",
      },
    });
    expect(res.status()).toBe(204);
  }
  await page.setViewportSize({ width: 390, height: 710 });
  await page.goto("/");
  await button(page, "Feed").click();
  await page.getByRole("textbox").fill("Ready for bed");
  // WebKit can move the document behind a modal as a keyboard opens.
  await page.evaluate(() => window.scrollTo(0, 192));
  await button(page, "Done").click();
  // The textarea contains this text before the new row reaches the page.
  // Wait for the log to settle before measuring the second interaction.
  await expect(page.getByRole("listitem")).toHaveCount(8);
  await expect(page.getByRole("listitem").first()).toContainText("Ready for bed");
  await expect(page.getByRole("heading", { name: "Today" })).toBeInViewport();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  await page.evaluate(() => window.scrollTo(0, 215));
  const edit = button(page, /Edit Feed/).nth(2);
  await expect(edit).toBeInViewport();
  const start = await page.evaluate(() => window.scrollY);
  await edit.click();
  await page.evaluate(() => window.scrollTo(0, 0));
  await button(page, "Close").click();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(start);
});

test("scrolling multiple time wheels in one frame keeps the displayed time", async ({
  page,
  context,
  baseURL,
}) => {
  await create(context, baseURL!);
  await page.goto("/");
  await button(page, "Previous day").click();
  await expect(page.getByRole("heading", { name: "Yesterday" })).toBeVisible();
  await button(page, "Change").click();
  const columns = page.getByRole("spinbutton");
  for (const col of await columns.all()) await col.press("Home");
  await columns.evaluateAll((nodes) => {
    nodes.forEach((node, i) => {
      const height = node.firstElementChild!.getBoundingClientRect().height;
      node.scrollTop = height * [14, 87, 1][i]!;
    });
  });
  await expect(columns.nth(0)).toHaveAttribute("aria-valuetext", "3");
  await expect(columns.nth(1)).toHaveAttribute("aria-valuetext", "27");
  await expect(columns.nth(2)).toHaveAttribute("aria-valuetext", "pm");
  await button(page, "Done").click();
  await expect(page.getByRole("listitem")).toContainText("3:27 pm");
});

test("cookie-only home screen launch and a dropped save acknowledgement", async ({
  page,
  context,
  browser,
  baseURL,
}) => {
  const slug = await create(context, baseURL!);
  // Playwright cannot intercept every WebKit request once the service worker takes control.
  // Exercise real service worker activation and recovery in the cold launch test.
  const standalone = await browser.newContext({
    baseURL,
    viewport: { width: 390, height: 844 },
    serviceWorkers: "block",
  });
  try {
    await standalone.addCookies(await context.cookies());
    await page.goto("/h/" + slug);
    const phone = await standalone.newPage();
    await phone.goto("/");
    await expect(button(phone, /Household and profile, Matt/)).toBeVisible();
    await expect(phone).toHaveURL(baseURL + "/h/" + slug);
    const drop = new Set(["POST", "PUT"]);
    await phone.route("**/entries", async (route) => {
      if (!drop.delete(route.request().method())) return route.continue();
      const response = await route.fetch();
      expect(response.status()).toBe(204);
      await route.abort("failed");
    });
    await button(phone, "Feed").click();
    await button(phone, "Done").click();
    await expect(phone.getByRole("alert")).toBeVisible();
    await expect(page.getByRole("listitem")).toHaveCount(1);
    await button(phone, "Done").click();
    await expect(phone.getByRole("dialog")).toHaveCount(0);
    await button(phone, /Edit Feed/).click();
    await button(phone, "Formula").click();
    await button(phone, "Done").click();
    await expect(phone.getByRole("alert")).toBeVisible();
    await expect(page.getByRole("listitem")).toContainText("Formula");
    await button(phone, "Done").click();
    await expect(phone.getByRole("dialog")).toHaveCount(0);
    const response = await standalone.request.get(baseURL + "/api/h/" + slug);
    const state = parse(stateSchema, await response.json());
    expect(state.state === "ready" && state.entries.length).toBe(1);
    expect(state).toMatchObject({ entries: [{ revision: 2, feed: "formula" }] });
  } finally {
    await standalone.close();
  }
});

test("a live update leaves an open draft intact and rejects a stale edit", async ({
  page,
  context,
  baseURL,
}) => {
  const slug = await create(context, baseURL!);
  const url = baseURL + "/api/h/" + slug + "/entries";
  const headers = { Origin: baseURL! };
  const entry = {
    id: crypto.randomUUID(),
    at: Date.now(),
    feed: "feed",
    change: null,
    note: "Original",
  };
  expect((await context.request.post(url, { headers, data: entry })).status()).toBe(204);
  await page.goto("/");
  await button(page, /Edit Feed/).click();
  await page.getByRole("textbox").fill("My unsaved note");

  const data = { ...entry, revision: 1, note: "Saved in another tab" };
  expect((await context.request.put(url, { headers, data })).status()).toBe(204);
  await expect(page.locator(".timeline")).toContainText(data.note);
  await expect(page.getByRole("textbox")).toHaveValue("My unsaved note");
  await button(page, "Done").click();
  await expect(page.getByRole("alert")).toContainText("changed in another tab");
  await expect(page.getByRole("textbox")).toHaveValue("My unsaved note");
  await button(page, "Close").click();
  await button(page, /Edit Feed/).click();
  await expect(page.getByRole("textbox")).toHaveValue(data.note);
});

test("compact layout, accessible forms and no horizontal overflow", async ({
  page,
  context,
  baseURL,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  const fits = async () => {
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
  };
  await page.goto("/");
  await button(page, "Join a household").waitFor();
  await fits();
  await audit(page);
  await button(page, "Create a household").click();
  await expect(button(page, "Continue")).toBeInViewport({ ratio: 1 });
  await fits();
  await audit(page);
  await create(context, baseURL!);
  await page.goto("/");
  await button(page, "Feed").waitFor();
  await fits();
  await audit(page);
  await button(page, "Feed").click();
  await button(page, "Change").click();
  await expect(button(page, "Done")).toBeInViewport({ ratio: 0.98 });
  await fits();
  await audit(page);
  await button(page, "Done").click();
  await expect(page.getByRole("listitem")).toHaveCount(1);
  await audit(page);
  await page.getByRole("radio", { name: "Week" }).click();
  await fits();
  await audit(page);
});

test("Home Screen metadata and device-specific launch artwork", async ({ browser, baseURL }) => {
  const screen = { width: 402, height: 874 };
  const device = await browser.newContext({
    baseURL,
    screen,
    viewport: screen,
    deviceScaleFactor: 3,
  });
  try {
    const page = await device.newPage();
    await page.goto("/");
    await button(page, "Create a household").waitFor();
    await expect(page.locator("meta[name=apple-mobile-web-app-capable]")).toHaveAttribute(
      "content",
      "yes",
    );
    await expect(page.locator("meta[name=apple-mobile-web-app-title]")).toHaveAttribute(
      "content",
      "Small Hours",
    );
    const manifest = await page.request.get("/manifest.webmanifest");
    expect(await manifest.json()).toMatchObject({
      name: "Small Hours",
      display: "standalone",
      id: "/",
      scope: "/",
      start_url: "/",
    });
    const asset = await page.evaluate(async () => {
      const icons = document.querySelectorAll<HTMLLinkElement>(
        'link[rel="apple-touch-startup-image"]',
      );
      const matches = [...icons].filter((link) => matchMedia(link.media).matches);
      const icon = document.querySelector<HTMLLinkElement>('link[rel="apple-touch-icon"]')!;
      return Promise.all(
        [icon, ...matches].map(async ({ href }) => {
          const img = new Image();
          img.src = href;
          await img.decode();
          return [new URL(href).pathname, img.naturalWidth, img.naturalHeight];
        }),
      );
    });
    expect(asset).toEqual([
      ["/apple-touch-icon.png", 180, 180],
      ["/launch/1206x2622.png", 1206, 2622],
    ]);
  } finally {
    await device.close();
  }
});

test("only the app shell survives a cold launch offline, then sync resumes", async ({
  page,
  context,
  baseURL,
}) => {
  const slug = await create(context, baseURL!);
  await page.goto("/");
  await expect(button(page, "Note")).toBeVisible();
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
  const manifest = await page.evaluate(async () => {
    const link = document.querySelector<HTMLLinkElement>('link[rel="manifest"]')!;
    const res = await fetch(link.href);
    return res.json();
  });
  expect(manifest).toMatchObject({
    name: "Small Hours",
    display: "standalone",
    start_url: "/",
    scope: "/",
  });
  const icon = await page.evaluate(async () => {
    const image = new Image();
    image.src = document.querySelector<HTMLLinkElement>('link[rel="apple-touch-icon"]')!.href;
    await image.decode();
    return [image.width, image.height];
  });
  expect(icon).toEqual([180, 180]);
  await button(page, "Note").click();
  await page.getByRole("textbox").fill("Private note");
  await button(page, "Done").click();
  await expect(page.getByRole("listitem")).toContainText("Private note");
  const urls = await page.evaluate(async () => {
    const stores = await Promise.all((await caches.keys()).map((name) => caches.open(name)));
    return (await Promise.all(stores.map((store) => store.keys())))
      .flat()
      .map((r) => new URL(r.url).pathname);
  });
  expect(urls).toContain("/");
  expect(urls.every((path) => path === "/" || path.startsWith("/assets/"))).toBe(true);
  await context.setOffline(true);
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(button(page, "Try again")).toBeVisible();
  await expect(page.getByText("Private note")).toHaveCount(0);
  await context.setOffline(false);
  await expect(page.getByText("Private note")).toBeVisible();
  await expect(page).toHaveURL(baseURL + "/h/" + slug);
});

test("a connection drop keeps the draft and catches up on return", async ({
  page,
  context,
  baseURL,
}) => {
  const slug = await create(context, baseURL!);
  await page.goto("/");
  await button(page, "Note").click();
  await page.getByRole("textbox").fill("Not sent yet");
  await context.setOffline(true);
  await button(page, "Done").click();
  await expect(page.getByRole("alert")).toBeVisible();
  expect(await page.getByRole("textbox").inputValue()).toBe("Not sent yet");
  const res = await context.request.post(baseURL + "/api/h/" + slug + "/entries", {
    headers: { Origin: baseURL! },
    data: {
      feed: "feed",
      change: null,
      id: crypto.randomUUID(),
      at: Date.now() - 90_000,
      note: "Other tab",
    },
  });
  expect(res.status()).toBe(204);
  await context.setOffline(false);
  await expect(page.locator(".timeline")).toContainText("Other tab");
  await button(page, "Done").click();
  await expect(page.getByRole("listitem")).toHaveCount(2);
});

test("household members, owner edit permissions, and compact view-only cards", async ({
  page,
  context,
  browser,
  baseURL,
}) => {
  const slug = await create(context, baseURL!);
  await page.goto("/h/" + slug);
  await button(page, "Feed").click();
  await button(page, "Breast").click();
  await page.getByRole("textbox").fill("Slept peacefully");
  await button(page, "Done").click();
  await expect(page.getByRole("listitem")).toContainText("Slept peacefully");

  const other = await browser.newContext({
    baseURL,
    viewport: { width: 320, height: 568 },
    timezoneId: zone,
  });
  try {
    const guest = await other.newPage();
    await guest.goto("/h/" + slug);
    await unlock(guest);
    await name(guest, "Nina");

    // Viewer taps another person's timeline row -> compact view-only entry card.
    await expect(button(guest, /Edit Feed/)).toHaveCount(0);
    await button(guest, /View Feed/).click();
    const entryDialog = guest.getByRole("dialog");
    await expect(entryDialog).toContainText("Matt");
    await expect(entryDialog).toContainText("Owner");
    await expect(entryDialog).toContainText("Breast");
    await expect(entryDialog).toContainText("Slept peacefully");
    await expect(entryDialog.getByRole("button", { name: "Delete entry" })).toHaveCount(0);
    await audit(guest);
    await button(guest, "Close").click();

    // Viewer opens Household -> sees members list, no Change PIN, and taps Matt for view-only member card.
    await button(guest, "Household and profile, Nina").click();
    await expect(guest.getByRole("dialog")).toContainText("Members");
    await expect(guest.getByRole("dialog")).toContainText("Matt");
    await expect(guest.getByRole("dialog")).toContainText("Nina");
    await expect(button(guest, "Change PIN")).toHaveCount(0);
    await expect(guest.getByRole("switch")).toHaveCount(0);
    await button(guest, "View Matt").click();
    await expect(guest.getByRole("dialog")).toContainText("Matt");
    await expect(guest.getByRole("dialog")).toContainText("Owner");
    await expect(guest.getByRole("dialog")).toContainText("1 entry");
    await audit(guest);
    await button(guest, "Back").click();
    await button(guest, "Close").click();

    // Owner opens Household -> sees members, views Nina's compact card, then grants edit permission.
    await button(page, "Household and profile, Matt").click();
    await expect(page.getByRole("dialog")).toContainText("Nina");
    await audit(page);
    await button(page, "View Nina").click();
    await expect(page.getByRole("dialog")).toContainText("Nina");
    await expect(page.getByRole("dialog")).toContainText("View only");
    await expect(page.getByRole("dialog")).toContainText("No entries logged yet");
    await audit(page);
    await button(page, "Back").click();

    const toggle = page.getByRole("switch", { name: "Allow Nina to edit entries" });
    await expect(toggle).not.toBeChecked();
    await toggle.click();
    await expect(toggle).toBeChecked();

    // Nina receives live permission upgrade and can edit Matt's existing entry.
    await expect(button(guest, /Edit Feed/)).toBeVisible();
    await button(guest, /Edit Feed/).click();
    await expect(guest.getByRole("dialog")).toContainText("Logged by Matt");
    await guest.getByRole("textbox").fill("Updated by Nina");
    await button(guest, "Done").click();
    await expect(guest.getByRole("listitem")).toContainText("Updated by Nina");
    await expect(guest.getByRole("listitem")).toContainText("Matt");
    await expect(page.locator(".timeline")).toContainText("Updated by Nina");

    // Owner revokes edit permission -> Nina returns to view-only on Matt's entry.
    await toggle.click();
    await expect(toggle).not.toBeChecked();
    await expect(button(guest, /Edit Feed/)).toHaveCount(0);
    await expect(button(guest, /View Feed/)).toBeVisible();
  } finally {
    await other.close();
  }
});

test("owner can change the household PIN with confirmation", async ({
  page,
  context,
  browser,
  baseURL,
}) => {
  const slug = await create(context, baseURL!);
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("/h/" + slug);
  await button(page, "Household and profile, Matt").click();
  await button(page, "Change PIN").click();
  await expect(page.getByRole("dialog", { name: "New household PIN" })).toBeVisible();
  await keypad(page, "2468");
  await button(page, "Continue").click();
  await expect(page.getByRole("dialog", { name: "Confirm new PIN" })).toBeVisible();
  await audit(page);
  await keypad(page, "9999");
  await button(page, "Change PIN").click();
  await expect(page.getByRole("alert")).toContainText("don’t match");
  await keypad(page, "2468");
  await button(page, "Change PIN").click();
  await expect(page.getByRole("status").filter({ hasText: "Household PIN updated" })).toBeVisible();

  const fresh = await browser.newContext({ baseURL });
  try {
    const newcomer = await fresh.newPage();
    await newcomer.goto("/h/" + slug);
    await unlock(newcomer, pin);
    await expect(newcomer.getByRole("alert")).toContainText("PIN");
    await unlock(newcomer, "2468");
    await expect(newcomer.getByLabel("Your name")).toBeVisible();
  } finally {
    await fresh.close();
  }
});
