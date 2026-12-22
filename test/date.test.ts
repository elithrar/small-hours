import { describe, expect, it } from "vitest";
import { clockAt, instant, isDay, shift } from "../shared/date";
import { localize } from "../src/i18n/locale";
import { newName } from "../worker/names";
import { slugPattern } from "../shared/model";

describe("the household clock", () => {
  it("keeps both occurrences of the repeated hour and rejects a nonexistent local minute", () => {
    const zone = "America/New_York";
    for (const hour of ["05", "06"]) {
      const fall = Date.parse("2026-11-01T" + hour + ":33:00Z");
      const local = clockAt(fall, zone);
      expect(local).toEqual({ day: "2026-11-01", hour: 1, minute: 33 });
      expect(instant(local, zone, fall)).toBe(fall);
    }
    expect(instant({ day: "2026-03-08", hour: 2, minute: 15 }, zone, Date.now())).toBeNull();
    expect(shift("2026-03-08", 1)).toBe("2026-03-09");
    expect(shift("2028-03-01", -1)).toBe("2028-02-29");
  });
  it("tells midnight from noon even on a phone outside the household zone", () => {
    const { time: timeLabel, elapsed } = localize("en");
    const time = Date.parse("2026-12-21T05:01:00Z");
    expect(clockAt(time, "America/Los_Angeles").day).toBe("2026-12-20");
    expect(timeLabel("America/New_York")(time)).toBe("12:01 am");
    expect(timeLabel("Asia/Bangkok")(time)).toBe("12:01 pm");
    expect(elapsed(time, time + 3_720_000)).toBe("1h 2m ago");
    expect(elapsed(time, time + 22_000)).toBe("Just now");
  });
  it("rejects normalized and malformed dates", () => {
    expect(isDay("2026-02-29")).toBe(false);
    expect(isDay("2026-05-34")).toBe(false);
    expect(isDay("2026-04-30")).toBe(true);
    expect(isDay("2026-2-3")).toBe(false);
  });
});

it("localizes calendar days, clocks, relative times and counts without changing the zone", () => {
  const midnight = Date.parse("2026-12-21T05:01:00Z");
  const zone = "America/New_York";
  for (const lang of ["es", "fr", "ru"] as const) {
    const locale = localize(lang);
    expect(locale.hour12).toBe(false);
    expect(locale.time(zone)(midnight)).toMatch(/^0?0:01$/);
    expect(locale.date("2026-12-21", { weekday: "long" })).toBe(
      { es: "lunes", fr: "lundi", ru: "понедельник" }[lang],
    );
    expect(locale.range("2026-12-30", "2027-01-05")).toMatch(/30.+5/);
  }
  expect(localize("es").elapsed(0, 3_720_000)).toBe("hace 1 h 2 min");
  expect(localize("fr").elapsed(0, 86_400_000)).toBe("il y a 1 j");
  expect(localize("fr").count("note", 0)).toBe("0 note");
  const ru = localize("ru");
  expect([1, 2, 5, 11, 21, 22].map((n) => ru.count("feed", n))).toEqual([
    "1 кормление",
    "2 кормления",
    "5 кормлений",
    "11 кормлений",
    "21 кормление",
    "22 кормления",
  ]);
});

it("uses URL-safe, three-word household names", () => {
  for (let i = 0; i < 500; i++) expect(newName()).toMatch(slugPattern);
});
