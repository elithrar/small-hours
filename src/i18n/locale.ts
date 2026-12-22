import type { Language } from "../../shared/model";
import { en, type Count, type Messages } from "./en";
import { es } from "./es";
import { fr } from "./fr";
import { ru } from "./ru";

const messages: Record<Language, Messages> = { en, es, fr, ru };

export function localize(language: Language) {
  const t = messages[language];
  const plurals = new Intl.PluralRules(language);
  const shortDate = new Intl.DateTimeFormat(language, {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
  const clock = { hour: "numeric", minute: "2-digit" } satisfies Intl.DateTimeFormatOptions;
  const hour12 = new Intl.DateTimeFormat(language, clock).resolvedOptions().hour12;

  function count(kind: Count, n: number) {
    const forms = t.counts[kind];
    const category = plurals.select(n);
    const form =
      category === "one" || category === "few" || category === "many"
        ? forms[category]
        : forms.other;
    return n + " " + (form ?? forms.other);
  }

  // Dates are already household calendar days. Only instants need the household zone.
  function date(day: string, options?: Intl.DateTimeFormatOptions) {
    const format = options
      ? new Intl.DateTimeFormat(language, { ...options, timeZone: "UTC" })
      : shortDate;
    return format.format(new Date(day));
  }

  function range(start: string, end: string) {
    return shortDate.formatRange(new Date(start), new Date(end));
  }

  function time(zone: string) {
    const format = new Intl.DateTimeFormat(language, { ...clock, timeZone: zone });
    return (at: number) => format.format(at).replace(/\s+/g, " ").toLocaleLowerCase(language);
  }

  function elapsed(at: number, now: number) {
    const minutes = Math.max(0, Math.floor((now - at) / 60_000));
    if (minutes < 1) return t.justNow;
    if (minutes < 60) return t.ago(minutes + t.minutes);
    if (minutes >= 1440) return t.ago(Math.floor(minutes / 1440) + t.days);
    const hours = Math.floor(minutes / 60) + t.hours;
    return t.ago(minutes % 60 ? hours + " " + (minutes % 60) + t.minutes : hours);
  }

  return { language, t, count, date, range, time, hour12, elapsed };
}
