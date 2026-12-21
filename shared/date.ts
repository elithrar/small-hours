import { fromAbsolute, parseDate, parseZonedDateTime } from "@internationalized/date";

export const FIRST_DAY = "2000-01-01";

export function isDay(day: string) {
  if (!/^20\d{2}-\d{2}-\d{2}$/.test(day)) return false;
  try {
    return parseDate(day).toString() === day;
  } catch {
    return false;
  }
}

export function validZone(zone: string) {
  try {
    new Intl.DateTimeFormat("en", { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

export function shift(day: string, days: number) {
  return parseDate(day).add({ days }).toString();
}

export function clockAt(at: number, zone: string) {
  const zoned = fromAbsolute(at, zone);
  return { day: zoned.toString().slice(0, 10), hour: zoned.hour, minute: zoned.minute };
}

export type Clock = ReturnType<typeof clockAt>;

// Preserve the chosen occurrence during a repeated fall-back hour. A missing
// spring-forward minute must be corrected by the person logging it.
export function instant(clock: Clock, zone: string, original: number): number | null {
  const { day, hour, minute } = clock;
  const local = day + "T" + two(hour) + ":" + two(minute) + "[" + zone + "]";
  const early = parseZonedDateTime(local, "earlier");
  if (early.hour !== hour || early.minute !== minute || early.toString().slice(0, 10) !== day)
    return null;
  const late = parseZonedDateTime(local, "later");
  const offset = fromAbsolute(original, zone).offset;
  return (late.offset === offset ? late : early).toDate().getTime();
}

export function two(n: number) {
  return String(n).padStart(2, "0");
}

export function dateLabel(day: string, options: Intl.DateTimeFormatOptions) {
  return new Intl.DateTimeFormat("en-US", { ...options, timeZone: "UTC" }).format(new Date(day));
}

export function timeLabel(at: number, zone: string) {
  const { hour, minute } = clockAt(at, zone);
  return (hour % 12 || 12) + ":" + two(minute) + (hour < 12 ? " am" : " pm");
}

export function elapsed(at: number, now: number) {
  const minutes = Math.max(0, Math.floor((now - at) / 60_000));
  if (minutes < 1) return "Just now";
  if (minutes < 60) return minutes + "m ago";
  if (minutes >= 1440) return Math.floor(minutes / 1440) + "d ago";
  return Math.floor(minutes / 60) + "h " + (minutes % 60 ? (minutes % 60) + "m " : "") + "ago";
}
