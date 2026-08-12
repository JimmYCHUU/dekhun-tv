/**
 * Asia/Dhaka conversion for the schedule editor.
 *
 * This exists because **`<input type="datetime-local">` is interpreted in the
 * browser's timezone.** A sub-editor working from London, or a developer whose
 * laptop is on UTC, would enter "19:00" and silently file the evening bulletin
 * at 01:00 Dhaka — with no error anywhere, and no way to notice until a reader
 * complained. The schedule would simply be six hours wrong.
 *
 * So the form takes a date and a time as separate plain strings and this module
 * attaches the offset explicitly. Bangladesh is UTC+06:00 with no daylight
 * saving — it observed DST exactly once, in 2009 — so the offset is a constant
 * rather than something to look up.
 */

/** '2026-08-13' + '19:00' → the UTC instant that names 19:00 in Dhaka. */
export function dhakaLocalToUtc(date: string, time: string): Date {
  return new Date(`${date}T${time}:00.000+06:00`);
}

/** The inverse, for pre-filling the edit form from a stored instant. */
export function utcToDhakaParts(iso: string): { date: string; time: string } {
  const shifted = new Date(Date.parse(iso) + 6 * 60 * 60 * 1000);
  const stamp = shifted.toISOString();
  return { date: stamp.slice(0, 10), time: stamp.slice(11, 16) };
}

/** Today's Dhaka calendar day, as `YYYY-MM-DD`. */
export function dhakaToday(): string {
  return new Date(Date.now() + 6 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

/** '19:00' for a stored instant, for read-only display in the CMS. */
export function dhakaClock(iso: string): string {
  return utcToDhakaParts(iso).time;
}
