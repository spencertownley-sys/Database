import type { AggregateGrid, DateColumn, SlotCounts } from "@/types";

/** One candidate time for the event: a run of consecutive slots on one date (or one whole day). */
export interface BestTime {
  date: string; // yyyy-MM-dd
  /** The slots the run covers, in grid order (one ALL_DAY_SLOT entry for all-day events). */
  slots: string[];
  /** Preferred + Available, taking the lowest across the run (everyone counted can make all of it). */
  canMakeIt: number;
  /** How many of `canMakeIt` marked Preferred for every slot of the run. */
  preferred: number;
  /** People with a Conflict in any slot of the run. */
  conflictNames: string[];
  /** People who marked Maybe somewhere in the run (and have no conflict in it). */
  maybeNames: string[];
  /** People with no answer for some slot of the run (and no conflict or maybe in it). */
  unfilledNames: string[];
}

export interface RankBestTimesInput {
  aggregate: AggregateGrid;
  dateColumns: DateColumn[];
  timeSlots: string[];
  slotMinutes: number;
  /** The event's length; runs cover enough consecutive slots to fit it. 0 means one slot. */
  durationMinutes: number;
  /** Today in the band's time zone (yyyy-MM-dd). Earlier dates are skipped. */
  today: string;
  limit?: number;
}

/** How many consecutive slots an event of `durationMinutes` needs (at least 1, at most the whole window). */
export function slotsNeeded(durationMinutes: number, slotMinutes: number, slotCount: number): number {
  if (slotCount <= 1 || !(slotMinutes > 0) || !(durationMinutes > 0)) return 1;
  return Math.min(slotCount, Math.max(1, Math.ceil(durationMinutes / slotMinutes)));
}

/** "yyyy-MM-dd" for `now` as seen in `timeZone`. */
export function todayInTimeZone(timeZone: string, now: Date = new Date()): string {
  try {
    // en-CA formats dates as yyyy-MM-dd.
    return new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(now);
  } catch {
    return now.toISOString().slice(0, 10);
  }
}

/**
 * Ranks the times that suit the most people. Each candidate is a run of
 * consecutive slots on one date long enough to fit the event, scored by its
 * weakest slot: most Preferred + Available, then fewest Conflicts, then most
 * Maybes, then earliest. Candidates nobody can make are dropped, and so are
 * runs overlapping a better one on the same date.
 */
export function rankBestTimes({
  aggregate,
  dateColumns,
  timeSlots,
  slotMinutes,
  durationMinutes,
  today,
  limit = 5,
}: RankBestTimesInput): BestTime[] {
  const runLength = slotsNeeded(durationMinutes, slotMinutes, timeSlots.length);
  const scored: (BestTime & { start: number; conflicts: number; maybes: number; order: number })[] = [];
  let order = 0;

  for (const col of dateColumns) {
    if (col.date < today) continue;
    const bySlot = aggregate[col.date];
    if (!bySlot) continue;
    for (let start = 0; start + runLength <= timeSlots.length; start++) {
      const slots = timeSlots.slice(start, start + runLength);
      const cells = slots.map((s) => bySlot[s]).filter((c): c is SlotCounts => !!c);
      if (cells.length !== slots.length) continue;

      const canMakeIt = Math.min(...cells.map((c) => c.preferred + c.available));
      if (canMakeIt === 0) continue;

      const conflict = new Set(cells.flatMap((c) => c.conflictNames));
      const maybe = new Set(cells.flatMap((c) => c.maybeNames).filter((n) => !conflict.has(n)));
      const unfilled = new Set(
        cells.flatMap((c) => c.unfilledNames).filter((n) => !conflict.has(n) && !maybe.has(n))
      );

      scored.push({
        date: col.date,
        start,
        slots,
        canMakeIt,
        preferred: Math.min(...cells.map((c) => c.preferred)),
        conflictNames: [...conflict],
        maybeNames: [...maybe],
        unfilledNames: [...unfilled],
        conflicts: Math.max(...cells.map((c) => c.conflict)),
        maybes: Math.min(...cells.map((c) => c.maybe)),
        order: order++,
      });
    }
  }

  scored.sort(
    (a, b) =>
      b.canMakeIt - a.canMakeIt ||
      a.conflicts - b.conflicts ||
      b.maybes - a.maybes ||
      a.order - b.order
  );

  // Greedy pick, skipping runs that overlap one already picked on the same date, so the list
  // offers different options rather than the same evening shifted by one slot.
  const picked: typeof scored = [];
  for (const run of scored) {
    if (picked.length >= limit) break;
    const overlaps = picked.some(
      (p) => p.date === run.date && run.start < p.start + runLength && p.start < run.start + runLength
    );
    if (!overlaps) picked.push(run);
  }

  return picked.map((r) => ({
    date: r.date,
    slots: r.slots,
    canMakeIt: r.canMakeIt,
    preferred: r.preferred,
    conflictNames: r.conflictNames,
    maybeNames: r.maybeNames,
    unfilledNames: r.unfilledNames,
  }));
}

/** "18:00" + 90 -> "19:30", wrapping past midnight. */
export function addMinutesToSlot(hhmm: string, minutes: number): string {
  const [h, m] = hhmm.split(":").map(Number);
  const total = (((h * 60 + m + minutes) % 1440) + 1440) % 1440;
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}
