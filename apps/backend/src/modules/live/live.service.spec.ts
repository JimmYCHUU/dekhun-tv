import { ProgrammeRecurrence } from '@prisma/client';
import { LiveService, type ProgrammeRow } from './live.service.js';
import {
  DAY_MS,
  dhakaDateKey,
  dhakaDayStartUtcMs,
  dhakaTimeOfDayMs,
  dhakaWeekday,
} from './dhaka-time.util.js';

/**
 * The schedule projection.
 *
 * `LiveService.expand` is static and pure precisely so it can be driven
 * directly, without a Nest testing module or a database. It is the whole
 * correctness surface of the live feature: everything the reader sees about
 * what is on now and what is next comes out of this function.
 */

/** 19:00 Asia/Dhaka on 2 January 2026, a Friday. */
const BASE = '2026-01-02';

function dhaka(date: string, time: string): Date {
  return new Date(`${date}T${time}:00.000+06:00`);
}

function row(over: Partial<ProgrammeRow> = {}): ProgrammeRow {
  return {
    id: 'p1',
    titleBn: 'সন্ধ্যার সংবাদ',
    titleEn: 'Evening News',
    descriptionBn: null,
    descriptionEn: null,
    hostBn: null,
    hostEn: null,
    thumbnailUrl: null,
    startsAt: dhaka(BASE, '19:00'),
    endsAt: dhaka(BASE, '20:00'),
    recurrence: ProgrammeRecurrence.NONE,
    recurrenceUntil: null,
    isRepeat: false,
    category: null,
    ...over,
  };
}

/** A window around a Dhaka wall-clock instant, in the shape the service uses. */
function windowAround(at: Date, backH = 12, fwdH = 72) {
  const ms = at.getTime();
  return [ms - backH * 3_600_000, ms + fwdH * 3_600_000] as const;
}

describe('dhaka-time.util', () => {
  it('reports the Dhaka wall-clock time of day, not UTC', () => {
    // 19:00 Dhaka is 13:00 UTC. The offset is the point.
    expect(dhakaTimeOfDayMs(dhaka(BASE, '19:00').getTime())).toBe(
      19 * 3_600_000,
    );
    expect(dhakaTimeOfDayMs(dhaka(BASE, '00:30').getTime())).toBe(30 * 60_000);
  });

  it('knows 2026-01-02 is a Friday in Dhaka', () => {
    // 0 = Sunday, so Friday is 5.
    expect(dhakaWeekday(dhaka(BASE, '19:00').getTime())).toBe(5);
  });

  it('round-trips a Dhaka calendar day', () => {
    const startMs = dhakaDayStartUtcMs('2026-08-13');
    expect(new Date(startMs).toISOString()).toBe('2026-08-12T18:00:00.000Z');
    expect(dhakaDateKey(startMs)).toBe('2026-08-13');
  });

  it('refuses a malformed date key rather than yielding NaN', () => {
    // An Invalid Date would propagate as NaN through every comparison and
    // silently produce an empty schedule.
    expect(() => dhakaDayStartUtcMs('13-08-2026')).toThrow();
  });
});

describe('LiveService.expand', () => {
  describe('NONE', () => {
    it('emits a one-off that intersects the window', () => {
      const [start, end] = windowAround(dhaka(BASE, '19:30'));
      const out = LiveService.expand([row()], start, end);
      expect(out).toHaveLength(1);
      expect(out[0].startsAt).toBe(dhaka(BASE, '19:00').toISOString());
    });

    it('drops a one-off outside the window', () => {
      const [start, end] = windowAround(dhaka('2026-03-01', '12:00'));
      expect(LiveService.expand([row()], start, end)).toHaveLength(0);
    });
  });

  describe('DAILY', () => {
    it('projects one airing per day across the window', () => {
      const [start, end] = windowAround(dhaka('2026-08-13', '12:00'));
      const out = LiveService.expand(
        [row({ recurrence: ProgrammeRecurrence.DAILY })],
        start,
        end,
      );
      // A 84-hour window contains either 3 or 4 daily airings depending on
      // where 19:00 falls; both are correct, an unbounded count is not.
      expect(out.length).toBeGreaterThanOrEqual(3);
      expect(out.length).toBeLessThanOrEqual(4);
      // Every airing keeps the 19:00 Dhaka wall-clock time.
      for (const o of out) {
        expect(dhakaTimeOfDayMs(Date.parse(o.startsAt))).toBe(19 * 3_600_000);
      }
    });

    it('never projects before the first airing', () => {
      const [start, end] = windowAround(dhaka(BASE, '19:30'));
      const out = LiveService.expand(
        [row({ recurrence: ProgrammeRecurrence.DAILY })],
        start,
        end,
      );
      const first = Math.min(...out.map((o) => Date.parse(o.startsAt)));
      expect(first).toBe(dhaka(BASE, '19:00').getTime());
    });

    it('stops at recurrenceUntil', () => {
      const [start, end] = windowAround(dhaka('2026-08-13', '12:00'));
      const out = LiveService.expand(
        [
          row({
            recurrence: ProgrammeRecurrence.DAILY,
            recurrenceUntil: dhaka('2026-08-13', '23:59'),
          }),
        ],
        start,
        end,
      );
      for (const o of out) {
        expect(Date.parse(o.startsAt)).toBeLessThanOrEqual(
          dhaka('2026-08-13', '23:59').getTime(),
        );
      }
    });

    /**
     * The regression this whole `- 1 day` bound exists for.
     *
     * A slot running 23:00–00:00 has its base row on the *previous* Dhaka day.
     * Without looking a day back, the late bulletin is invisible for its entire
     * run — and 23:30 is one of the likeliest moments for someone to check
     * whether the channel is on.
     */
    it('finds the 23:00–00:00 slot at 23:30', () => {
      const late = row({
        id: 'late',
        startsAt: dhaka(BASE, '23:00'),
        endsAt: dhaka('2026-01-03', '00:00'),
        recurrence: ProgrammeRecurrence.DAILY,
      });
      const at = dhaka('2026-08-13', '23:30').getTime();
      const out = LiveService.expand([late], at - 3_600_000, at + 3_600_000);
      const playing = out.filter(
        (o) => Date.parse(o.startsAt) <= at && Date.parse(o.endsAt) > at,
      );
      expect(playing).toHaveLength(1);
    });

    it('finds the same slot at 00:30, when it started yesterday', () => {
      const overnight = row({
        id: 'overnight',
        startsAt: dhaka(BASE, '00:00'),
        endsAt: dhaka(BASE, '06:00'),
        recurrence: ProgrammeRecurrence.DAILY,
      });
      const at = dhaka('2026-08-13', '00:30').getTime();
      const out = LiveService.expand([overnight], at - 3_600_000, at + 60_000);
      const playing = out.filter(
        (o) => Date.parse(o.startsAt) <= at && Date.parse(o.endsAt) > at,
      );
      expect(playing).toHaveLength(1);
    });
  });

  describe('WEEKLY', () => {
    it('projects only onto the base weekday', () => {
      const [start, end] = windowAround(dhaka('2026-08-13', '12:00'), 12, 24 * 21);
      const out = LiveService.expand(
        [row({ recurrence: ProgrammeRecurrence.WEEKLY })],
        start,
        end,
      );
      expect(out.length).toBeGreaterThan(0);
      for (const o of out) {
        expect(dhakaWeekday(Date.parse(o.startsAt))).toBe(5); // Friday
      }
    });

    it('emits nothing in a window that misses the weekday', () => {
      // Saturday 08:00 → Sunday 08:00 contains no Friday.
      const start = dhaka('2026-08-15', '08:00').getTime();
      const out = LiveService.expand(
        [row({ recurrence: ProgrammeRecurrence.WEEKLY })],
        start,
        start + DAY_MS,
      );
      expect(out).toHaveLength(0);
    });
  });

  describe('boundaries', () => {
    it('treats a slot as half-open [start, end)', () => {
      const at = dhaka(BASE, '20:00').getTime(); // exactly the end
      const out = LiveService.expand([row()], at - DAY_MS, at + DAY_MS);
      const playing = out.filter(
        (o) => Date.parse(o.startsAt) <= at && Date.parse(o.endsAt) > at,
      );
      // A programme ending at 20:00 is not still on air at 20:00.
      expect(playing).toHaveLength(0);
    });

    it('ignores a row whose duration is not positive', () => {
      // Guarded by a CHECK constraint, but a bad row reaching the loop would
      // otherwise emit airings forever.
      const bad = row({ endsAt: dhaka(BASE, '19:00') });
      const [start, end] = windowAround(dhaka(BASE, '19:30'));
      expect(LiveService.expand([bad], start, end)).toHaveLength(0);
    });

    it('returns occurrences sorted by start', () => {
      const [start, end] = windowAround(dhaka('2026-08-13', '12:00'));
      const out = LiveService.expand(
        [
          row({ id: 'a', recurrence: ProgrammeRecurrence.DAILY }),
          row({
            id: 'b',
            startsAt: dhaka(BASE, '07:00'),
            endsAt: dhaka(BASE, '08:00'),
            recurrence: ProgrammeRecurrence.DAILY,
          }),
        ],
        start,
        end,
      );
      const times = out.map((o) => o.startsAt);
      expect(times).toEqual([...times].sort());
    });

    it('gives each airing a stable, distinct occurrenceId', () => {
      const [start, end] = windowAround(dhaka('2026-08-13', '12:00'));
      const out = LiveService.expand(
        [row({ recurrence: ProgrammeRecurrence.DAILY })],
        start,
        end,
      );
      const ids = out.map((o) => o.occurrenceId);
      expect(new Set(ids).size).toBe(ids.length);
      expect(ids[0]).toBe(`p1:${out[0].startsAt}`);
    });
  });

  describe('overlap', () => {
    /**
     * Latest start wins. A special bulletin dropped inside a rolling-headlines
     * block is the more specific editorial intent — which is why overlaps are
     * allowed at write time rather than rejected.
     */
    it('lets the caller resolve overlaps by latest start', () => {
      const at = dhaka(BASE, '15:30').getTime();
      const block = row({
        id: 'block',
        startsAt: dhaka(BASE, '14:00'),
        endsAt: dhaka(BASE, '17:00'),
      });
      const special = row({
        id: 'special',
        startsAt: dhaka(BASE, '15:00'),
        endsAt: dhaka(BASE, '16:00'),
      });

      const out = LiveService.expand([block, special], at - DAY_MS, at + DAY_MS);
      const playing = out
        .filter(
          (o) => Date.parse(o.startsAt) <= at && Date.parse(o.endsAt) > at,
        )
        .sort((a, b) => b.startsAt.localeCompare(a.startsAt));

      expect(playing).toHaveLength(2);
      expect(playing[0].programmeId).toBe('special');
    });
  });
});
