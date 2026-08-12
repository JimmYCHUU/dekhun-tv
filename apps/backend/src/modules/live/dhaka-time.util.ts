/**
 * Asia/Dhaka arithmetic for the broadcast schedule.
 *
 * Bangladesh is UTC+06:00 with no daylight saving. It observed DST exactly
 * once — 19 June to 31 December 2009 — and a forward-looking programme
 * schedule cannot reach backwards into it. So a fixed offset is not an
 * approximation here, it is the correct model.
 *
 * Using the offset rather than `Intl.DateTimeFormat` matters for three
 * reasons: the projection is exact rather than parse-and-reformat, it
 * allocates nothing in a loop that runs across a 84-hour window, and — most
 * importantly — it does not depend on the container's `TZ` environment
 * variable. `TZ=Asia/Dhaka` is set in compose today, but a schedule that
 * silently shifts by six hours because someone changed a deployment variable
 * is not a failure anyone would attribute to this file.
 *
 * Every function is pure. This is the whole correctness surface of the live
 * schedule, and it is unit-tested directly.
 */

export const DHAKA_OFFSET_MS = 6 * 60 * 60 * 1000;
export const DAY_MS = 24 * 60 * 60 * 1000;

/** UTC instant → the same instant expressed in Dhaka wall-clock milliseconds. */
export function toDhakaMs(utcMs: number): number {
  return utcMs + DHAKA_OFFSET_MS;
}

/** Dhaka wall-clock milliseconds → the UTC instant they name. */
export function fromDhakaMs(dhakaMs: number): number {
  return dhakaMs - DHAKA_OFFSET_MS;
}

/** Whole days since the epoch, counted in Dhaka local terms. */
export function dhakaDayIndex(utcMs: number): number {
  return Math.floor(toDhakaMs(utcMs) / DAY_MS);
}

/** Milliseconds since the previous Dhaka midnight. */
export function dhakaTimeOfDayMs(utcMs: number): number {
  const local = toDhakaMs(utcMs);
  return local - Math.floor(local / DAY_MS) * DAY_MS;
}

/**
 * Day of the week in Dhaka, 0 = Sunday.
 *
 * 1 January 1970 was a Thursday, so day index 0 is a Thursday and the offset
 * of 4 rotates that onto a Sunday-first week.
 */
export function dhakaWeekday(utcMs: number): number {
  return (((dhakaDayIndex(utcMs) + 4) % 7) + 7) % 7;
}

/** `YYYY-MM-DD` for the Dhaka calendar day an instant falls in. */
export function dhakaDateKey(utcMs: number): string {
  return new Date(toDhakaMs(utcMs)).toISOString().slice(0, 10);
}

/**
 * Start of a Dhaka calendar day, as a UTC instant.
 *
 * Throws on a malformed key rather than returning an Invalid Date that would
 * propagate as `NaN` through every downstream comparison and silently produce
 * an empty schedule.
 */
export function dhakaDayStartUtcMs(dateKey: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) {
    throw new Error(`Invalid Dhaka date key: ${dateKey}`);
  }
  const parsed = Date.parse(`${dateKey}T00:00:00.000Z`);
  if (Number.isNaN(parsed)) {
    throw new Error(`Invalid Dhaka date key: ${dateKey}`);
  }
  return fromDhakaMs(parsed);
}
